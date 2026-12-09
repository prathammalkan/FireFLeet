package com.nisflow.firefleet.core.sync

import com.nisflow.firefleet.core.data.FireFleetRepository
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.TransactionRecord
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant

/**
 * Lightweight Supabase PostgREST + GoTrue Auth sync engine.
 * Optional: local-first SQLite works 100% offline with zero account required.
 */
object SupabaseCloudSync {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun signInWithPasswordOrMagicLink(
        supabaseUrl: String,
        anonKey: String,
        email: String,
        password: String?
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val base = supabaseUrl.trimEnd('/')
            if (!password.isNullOrBlank()) {
                val resp = postJson(
                    url = "$base/auth/v1/token?grant_type=password",
                    anonKey = anonKey,
                    bearer = null,
                    body = JSONObject()
                        .put("email", email.trim())
                        .put("password", password)
                        .toString()
                )
                val obj = JSONObject(resp)
                val user = obj.getJSONObject("user")
                val accessToken = obj.getString("access_token")
                val refreshToken = obj.optString("refresh_token", "")
                val uid = user.getString("id")
                return@runCatching "SIGNED_IN:$uid:$accessToken:$refreshToken"
            } else {
                postJson(
                    url = "$base/auth/v1/otp",
                    anonKey = anonKey,
                    bearer = null,
                    body = JSONObject().put("email", email.trim()).toString()
                )
                return@runCatching "OTP_SENT"
            }
        }
    }

    suspend fun flushOutbox(repo: FireFleetRepository): Int = withContext(Dispatchers.IO) {
        val state = repo.prefs.state.value
        val base = state.supabaseUrl ?: return@withContext 0
        val key = state.supabaseAnonKey ?: return@withContext 0
        val uid = state.cloudUserId ?: return@withContext 0
        val token = repo.prefs.getAccessToken() ?: return@withContext 0

        val items = repo.db.getOutboxItems()
        var synced = 0
        for ((id, kind, payload) in items) {
            val ok = runCatching {
                when (kind) {
                    "upsert_budget" -> {
                        val b = json.decodeFromString<BudgetRecord>(payload)
                        val body = JSONObject()
                            .put("id", b.id)
                            .put("user_id", uid)
                            .put("amount", b.amountMinor.toDouble() / b.currency.minorFactor.toDouble())
                            .put("currency", b.currency.code)
                            .put("period_type", b.periodType.wire)
                            .put("start_date", b.startDate)
                            .put("end_date", b.endDate)
                            .put("status", b.status.wire)
                            .put("finished_at", b.finishedAtIso)
                            .put("distribution_strategy", b.distributionStrategy.wire)
                            .put("carryover_cents", b.carryOverMinor)
                            .put("auto_add_rest", b.autoAddRest)
                        postJson(
                            url = "$base/rest/v1/budgets",
                            anonKey = key,
                            bearer = token,
                            body = JSONArray().put(body).toString(),
                            prefer = "resolution=merge-duplicates"
                        )
                    }
                    "upsert_transaction" -> {
                        val t = json.decodeFromString<TransactionRecord>(payload)
                        val factor = repo.activeBudget.value?.currency?.minorFactor ?: 100L
                        val body = JSONObject()
                            .put("id", t.id)
                            .put("user_id", uid)
                            .put("budget_id", t.budgetId)
                            .put("amount", t.amountMinor.toDouble() / factor.toDouble())
                            .put("category", t.categorySlug)
                            .put("comment", t.comment)
                            .put("created_at", t.createdAtIso)
                            .put("entry_type", t.entryType.wire)
                            .put("client_tx_id", t.clientTxId)
                        postJson(
                            url = "$base/rest/v1/transactions",
                            anonKey = key,
                            bearer = token,
                            body = JSONArray().put(body).toString(),
                            prefer = "resolution=merge-duplicates"
                        )
                    }
                    "delete_transaction" -> {
                        deleteRequest(
                            url = "$base/rest/v1/transactions?id=eq.$payload&user_id=eq.$uid",
                            anonKey = key,
                            bearer = token
                        )
                    }
                    "upsert_category" -> {
                        val c = json.decodeFromString<CategoryRecord>(payload)
                        val body = JSONObject()
                            .put("id", c.id)
                            .put("user_id", uid)
                            .put("name", c.name)
                            .put("emoji", c.emoji)
                            .put("color", c.colorHex)
                            .put("slug", c.slug)
                            .put("usage_count", c.usageCount)
                            .put("is_archived", c.isArchived)
                        postJson(
                            url = "$base/rest/v1/categories",
                            anonKey = key,
                            bearer = token,
                            body = JSONArray().put(body).toString(),
                            prefer = "resolution=merge-duplicates"
                        )
                    }
                }
            }.isSuccess

            if (!ok) break
            repo.db.deleteOutboxItem(id)
            synced++
        }

        if (synced > 0) {
            repo.prefs.updateLastSynced(Instant.now().toString())
            repo.refreshMemoryFromDb()
        }
        synced
    }

    private fun postJson(
        url: String,
        anonKey: String,
        bearer: String?,
        body: String,
        prefer: String? = null
    ): String {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 10_000
            readTimeout = 12_000
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Content-Type", "application/json")
            if (!bearer.isNullOrBlank()) setRequestProperty("Authorization", "Bearer $bearer")
            if (!prefer.isNullOrBlank()) setRequestProperty("Prefer", prefer)
        }
        OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body) }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
        if (code !in 200..299) throw IllegalStateException("HTTP $code: $text")
        return text
    }

    private fun deleteRequest(url: String, anonKey: String, bearer: String) {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "DELETE"
            connectTimeout = 10_000
            readTimeout = 12_000
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Authorization", "Bearer $bearer")
        }
        val code = conn.responseCode
        if (code !in 200..299) throw IllegalStateException("HTTP $code")
    }
}
