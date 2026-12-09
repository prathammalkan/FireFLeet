package com.nisflow.firefleet.ui.main

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.PeriodType
import com.nisflow.firefleet.ui.screens.OnboardingSetupScreen
import com.nisflow.firefleet.ui.theme.FireFleetTheme
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate

class MainScreenTest {
    @get:Rule
    val composeTestRule = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun onboardingSetup_showsSpendingLimitHeadline() {
        composeTestRule.setContent {
            FireFleetTheme {
                OnboardingSetupScreen(
                    carryOverMinor = 0L,
                    onCreateBudget = { _: String, _: CurrencyCode, _: PeriodType, _: LocalDate, _: DistributionStrategy, _: Boolean -> }
                )
            }
        }
        composeTestRule.onNodeWithText("Set your spending limit").assertExists()
    }
}
