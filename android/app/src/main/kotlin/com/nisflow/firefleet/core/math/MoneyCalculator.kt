package com.nisflow.firefleet.core.math

import kotlin.math.roundToLong

data class ExpressionResult(
    val valid: Boolean,
    val minorUnits: Long,
    val hasOperator: Boolean,
    val error: String? = null
)

private sealed interface Token {
    data class Num(val value: Double) : Token
    data class Op(val value: Char) : Token
}

/**
 * Cross-platform arithmetic expression evaluator matching shared/firefleet-spec/math-vectors.json
 * and src/lib/calculator.ts down to the single minor unit.
 */
object MoneyCalculator {
    const val MAX_MONEY_AMOUNT: Double = 9_999_999.0

    private fun normalizeExpression(raw: String): String {
        return raw.trim()
            .replace('×', '*')
            .replace('÷', '/')
            .replace('−', '-')
            .replace(Regex("\\s+"), "")
    }

    private fun tokenize(expr: String): List<Token>? {
        val tokens = mutableListOf<Token>()
        var i = 0

        while (i < expr.length) {
            val ch = expr[i]
            if (ch.isDigit() || ch == '.') {
                val sb = StringBuilder()
                var dotSeen = false
                while (i < expr.length && (expr[i].isDigit() || expr[i] == '.')) {
                    if (expr[i] == '.') {
                        if (dotSeen) return null
                        dotSeen = true
                    }
                    sb.append(expr[i])
                    i++
                }
                val numStr = sb.toString()
                val parsed = if (numStr == ".") 0.0 else numStr.toDoubleOrNull() ?: return null
                if (!parsed.isFinite()) return null
                tokens.add(Token.Num(parsed))
                continue
            }

            if (ch == '+' || ch == '-' || ch == '*' || ch == '/') {
                if (tokens.isEmpty()) {
                    if (ch == '+') {
                        i++
                        continue
                    }
                    return null
                }
                val prev = tokens.last()
                if (prev is Token.Op) {
                    tokens[tokens.lastIndex] = Token.Op(ch)
                } else {
                    tokens.add(Token.Op(ch))
                }
                i++
                continue
            }

            return null
        }

        while (tokens.isNotEmpty() && tokens.last() is Token.Op) {
            tokens.removeAt(tokens.lastIndex)
        }

        return tokens
    }

    fun evaluate(rawExpr: String, minorFactor: Long = 100L): ExpressionResult {
        val factor = if (minorFactor == 1L) 1L else 100L
        val cleaned = normalizeExpression(rawExpr)

        if (cleaned.isEmpty()) {
            return ExpressionResult(valid = true, minorUnits = 0L, hasOperator = false)
        }

        val tail = if (cleaned.length > 1) cleaned.substring(1) else ""
        val hasOperator = tail.any { it == '+' || it == '-' || it == '*' || it == '/' }
        val tokens = tokenize(cleaned)
            ?: return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Invalid expression")

        if (tokens.isEmpty()) {
            return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Invalid expression")
        }

        // Pass 1: evaluate * and /
        val pass1 = mutableListOf<Token>()
        pass1.add(tokens[0])
        var i = 1
        while (i + 1 < tokens.size) {
            val op = tokens[i]
            val rhs = tokens[i + 1]
            if (op !is Token.Op || rhs !is Token.Num) break

            if (op.value == '*' || op.value == '/') {
                val lhs = pass1.removeAt(pass1.lastIndex)
                if (lhs !is Token.Num) {
                    return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Invalid expression")
                }
                if (op.value == '/' && rhs.value == 0.0) {
                    return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Cannot divide by zero")
                }
                val result = if (op.value == '*') lhs.value * rhs.value else lhs.value / rhs.value
                pass1.add(Token.Num(result))
            } else {
                pass1.add(op)
                pass1.add(rhs)
            }
            i += 2
        }

        // Pass 2: evaluate + and -
        val first = pass1.firstOrNull() as? Token.Num
            ?: return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Invalid expression")
        var acc = first.value
        var j = 1
        while (j + 1 < pass1.size) {
            val op = pass1[j]
            val rhs = pass1[j + 1]
            if (op !is Token.Op || rhs !is Token.Num) break
            acc = if (op.value == '+') acc + rhs.value else acc - rhs.value
            j += 2
        }

        if (!acc.isFinite() || acc.isNaN()) {
            return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Invalid result")
        }

        val minorUnits = (acc * factor.toDouble()).roundToLong()
        val amount = minorUnits.toDouble() / factor.toDouble()

        if (minorUnits < 0L) {
            return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Amount must be positive")
        }
        if (amount > MAX_MONEY_AMOUNT) {
            return ExpressionResult(valid = false, minorUnits = 0L, hasOperator = hasOperator, error = "Exceeds maximum budget limit")
        }

        return ExpressionResult(valid = true, minorUnits = minorUnits, hasOperator = hasOperator)
    }

    fun appendKey(prev: String, key: String): String {
        if (key == "C" || key == "AC") return "0"

        if (key == "⌫") {
            val next = if (prev.length > 1) prev.dropLast(1) else "0"
            return next.ifEmpty { "0" }
        }

        val normalizedKey = when (key) {
            "×" -> "*"
            "÷" -> "/"
            "−" -> "-"
            else -> key
        }
        val isOp = normalizedKey.length == 1 && normalizedKey[0] in charArrayOf('+', '-', '*', '/')
        val displayOp = when (normalizedKey) {
            "*" -> "×"
            "/" -> "÷"
            else -> normalizedKey
        }

        if (isOp) {
            if (prev == "0" && normalizedKey != "-") return prev
            if (prev.last() in charArrayOf('+', '-', '*', '/', '×', '÷')) {
                return prev.dropLast(1) + displayOp
            }
            if (prev.endsWith('.')) {
                return "${prev}0$displayOp"
            }
            return if (prev.length < 24) "$prev$displayOp" else prev
        }

        val lastSegment = prev.split('+', '-', '*', '/', '×', '÷').lastOrNull() ?: prev

        if (key == ".") {
            if ('.' in lastSegment) return prev
            if (lastSegment.isEmpty()) return "${prev}0."
            return if (prev.length < 24) "$prev." else prev
        }

        if ('.' in lastSegment) {
            val dec = lastSegment.substringAfter('.', "")
            if (dec.length >= 2) return prev
        }

        if (prev == "0") return key
        if (lastSegment == "0") return prev.dropLast(1) + key
        return if (prev.length < 24) "$prev$key" else prev
    }
}
