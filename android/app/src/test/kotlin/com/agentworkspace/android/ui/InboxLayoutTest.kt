package com.agentworkspace.android.ui

import androidx.compose.material3.Surface
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import com.agentworkspace.control.InboxCards
import com.agentworkspace.control.WorkspaceSnapshot
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.nio.file.Files
import java.nio.file.Path

/**
 * The layout of the phone Inbox (openspec inbox-mattermost), checked on the emulator on 2026-11-28:
 * "Run now" was a 36 dp button at the end of the 32 dp filter chips, out of view at 412 dp; Done and
 * Mark unread were at the end of the card screen, under the ask field.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h900dp-xxhdpi")
class InboxLayoutTest {
    @get:Rule
    val compose = createComposeRule()

    private val snapshot: WorkspaceSnapshot by lazy { fixture("inbox-cards") }

    /** 2 topics, a card of a deleted topic and an invalid card (openspec inbox-topic-agent). */
    private val topics: WorkspaceSnapshot by lazy { fixture("inbox-topics") }

    private fun fixture(name: String): WorkspaceSnapshot {
        val dir = Path.of(requireNotNull(System.getProperty("aw.schema.dir")))
        val expected =
            Json.parseToJsonElement(
                Files.readString(dir.resolve("fixtures/merge/$name/expected.json")),
            )
        val view = expected.jsonObject.getValue("view").jsonObject
        return WorkspaceSnapshot(
            workspace = "demo",
            phone = "pixel-9",
            keyPrefix = "AW",
            tasks = emptyList(),
            projects = emptyList(),
            devices = emptyList(),
            presence = emptyList(),
            issues = emptyList(),
            gateTexts = emptyMap(),
            bindings = emptyMap(),
            cards = InboxCards.fromView(view),
            sources = (view["sources"] as? JsonArray)?.map { it.jsonObject }.orEmpty(),
        )
    }

    @Test
    fun runNowIsInTheTitleRowAndInView() {
        compose.setContent { AwTheme { Surface { InboxScreen(snapshot, openCard = null, onOpen = {}, onRun = {}) } } }
        compose.onNodeWithText("Run now").assertIsDisplayed().assertHeightIsEqualTo(36.dp)
    }

    /** A topic session that crashed on the collecting device: one row with "Resume session" (agent-session-link). */
    @Test
    fun aStoppedTopicSessionHasOneRowWithResumeSession() {
        val health =
            Json
                .parseToJsonElement(
                    """{"inbox":{"source":"mattermost","triage":"stopped","sessions":[""" +
                        """{"topic":"direct","state":"crashed","cause":"the agent exited"},""" +
                        """{"topic":"release","state":"running"}]}}""",
                ).jsonObject
        var resumed: Pair<String, String>? = null
        compose.setContent {
            AwTheme {
                Surface {
                    InboxScreen(
                        snapshot.copy(health = mapOf("ubuntu-01" to health)),
                        openCard = null,
                        onOpen = {},
                        onRun = {},
                        onResumeTopic = { source, topic -> resumed = source to topic },
                    )
                }
            }
        }
        compose.onNodeWithText("Session stopped: direct: the agent exited").assertIsDisplayed()
        compose.onAllNodesWithText("Resume session").assertCountEquals(1)
        compose
            .onNodeWithText("Resume session")
            .assertIsDisplayed()
            .assertHeightIsEqualTo(36.dp)
            .performClick()
        assertEquals("mattermost" to "direct", resumed)
        // "Run now" does not depend on the topic sessions.
        compose.onNodeWithText("Run now").assertIsEnabled()
    }

    @Test
    fun theTopicFilterShowsTheUnreadCardsAndSelectsATopic() {
        compose.setContent { AwTheme { Surface { InboxScreen(topics, openCard = null, onOpen = {}, onRun = {}) } } }
        compose.onNodeWithText("Unread 5").performScrollTo().assertIsDisplayed()
        // The invalid card is not in the list.
        compose.onAllNodesWithText("Review 41").assertCountEquals(0)
        compose.onNodeWithText("Topic").performScrollTo().performClick()
        compose.onNodeWithText("   old-topic").assertIsDisplayed()
        compose.onNodeWithText("3").assertIsDisplayed()
        compose.onNodeWithText("   Reviews").performClick()
        compose.onNodeWithText("Clear").assertIsDisplayed()
        compose.onNodeWithText("Review 41 again").assertIsDisplayed()
        compose.onAllNodesWithText("Card of a deleted topic").assertCountEquals(0)
    }

    @Test
    fun theFilterInvalidShowsTheInvalidCards() {
        compose.setContent { AwTheme { Surface { InboxScreen(topics, openCard = null, onOpen = {}, onRun = {}) } } }
        compose.onNodeWithText("Invalid").performScrollTo().performClick()
        compose.onNodeWithText("Review 41").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun anInvalidCardHasItsReasonMarkValidAndTheNewCard() {
        val card = topics.cards.first { it.invalid != null }
        var valid = 0
        var opened: String? = null
        compose.setContent {
            AwTheme {
                Surface {
                    CardScreen(
                        card,
                        topics,
                        { _, _, _ -> },
                        {},
                        false,
                        {},
                        {},
                        {},
                        {},
                        onValid = { valid += 1 },
                        onOpenCard = { opened = it },
                    )
                }
            }
        }
        compose.onNodeWithText("Invalid: Merged").assertIsDisplayed()
        compose.onNodeWithText("Mark valid").assertHeightIsEqualTo(36.dp).performClick()
        compose.onNodeWithText("Open the new card").assertHeightIsEqualTo(36.dp).performClick()
        assertEquals(1, valid)
        assertEquals(card.invalid?.replacedBy, opened)
    }

    @Test
    fun theCardActionsAreInViewAndOneHeight() {
        val card = snapshot.cards.first { it.category == "question" }
        compose.setContent {
            AwTheme {
                Surface {
                    CardScreen(card, snapshot, { _, _, _ -> }, {}, false, {}, {}, {}, {})
                }
            }
        }
        compose.onNodeWithText("Done").assertIsDisplayed().assertHeightIsEqualTo(36.dp)
        val unread = if (card.read) "Mark unread" else "Mark read"
        compose.onNodeWithText(unread).assertIsDisplayed().assertHeightIsEqualTo(36.dp)
        // Done is at the top, above the messages, not at the end under the ask field.
        val done = compose.onNodeWithText("Done").getUnclippedBoundsInRoot().top
        val messages = compose.onNodeWithText("Messages").getUnclippedBoundsInRoot().top
        assertTrue("Done at $done is not above Messages at $messages", done < messages)
    }
}
