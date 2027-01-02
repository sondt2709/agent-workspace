package com.agentworkspace.android.ui

import androidx.compose.material3.Surface
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.agentworkspace.control.InboxCards
import com.agentworkspace.control.LastSessionChoices
import com.agentworkspace.control.NewTaskDraft
import com.agentworkspace.control.WorkspaceSnapshot
import com.agentworkspace.shared.merge.SessionOptions
import com.agentworkspace.shared.merge.WorkspaceView
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.nio.file.Files
import java.nio.file.Path

/**
 * The "Create task" form of an Inbox card (openspec agent-session-link): the section "Agent session"
 * with the radio and the agent fields, as the desktop CardDialog. The task gets the assignee, the
 * session host and the session options only with "Start a session now".
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h2400dp-xxhdpi")
class CardTaskFormTest {
    @get:Rule
    val compose = createComposeRule()

    private val snapshot: WorkspaceSnapshot by lazy {
        val dir = Path.of(requireNotNull(System.getProperty("aw.schema.dir")))

        fun read(path: String) = Json.parseToJsonElement(Files.readString(dir.resolve(path))).jsonObject
        val json = Json { ignoreUnknownKeys = true }
        val view =
            json.decodeFromJsonElement(
                WorkspaceView.serializer(),
                read("fixtures/merge/task-rules/expected.json").getValue("view"),
            )
        val inbox = read("fixtures/merge/inbox-cards/expected.json").getValue("view").jsonObject
        WorkspaceSnapshot(
            workspace = "demo",
            phone = "pixel-9",
            keyPrefix = "AW",
            tasks = view.tasks,
            projects = view.projects,
            devices = view.devices,
            presence = emptyList(),
            issues = emptyList(),
            gateTexts = emptyMap(),
            bindings = emptyMap(),
            cards = InboxCards.fromView(inbox),
            sources = (inbox["sources"] as? JsonArray)?.map { it.jsonObject }.orEmpty(),
        )
    }

    private fun openForm(onCreate: (NewTaskDraft) -> Unit) {
        val card = snapshot.cards.first { it.category == "action" && it.tasks.isEmpty() }
        val choices = LastSessionChoices.of(LastSessionChoices.input(snapshot, "billing-api", emptyList()))
        compose.setContent {
            AwTheme {
                Surface {
                    CardScreen(
                        card = card,
                        snapshot = snapshot,
                        onSet = { _, _, _ -> },
                        onProject = {},
                        creating = false,
                        onReply = {},
                        onAsk = {},
                        onCreateTask = onCreate,
                        onOpenTask = {},
                        loadChoices = { choices },
                    )
                }
            }
        }
        compose.onNodeWithText("Create task…").performClick()
    }

    @Test
    fun startASessionNowGivesTheAssigneeTheHostAndTheOptions() {
        var created: NewTaskDraft? = null
        openForm { created = it }
        compose.onNodeWithText("Agent session").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Start a session now").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Create task").performScrollTo().performClick()
        val draft = requireNotNull(created)
        assertEquals("billing-api", draft.project)
        assertEquals("claude@ubuntu-01", draft.assignee)
        assertEquals("tmux", draft.sessionHost)
        assertEquals(SessionOptions.SKIP, draft.sessionOptions?.permissionMode)
    }

    // Openspec orca-always-in-runs-in: no device reports Orca, so the form goes back to tmux.
    @Test
    fun aSelectedOrcaThatIsNotAvailableGoesBackToTmuxWithTheCause() {
        var created: NewTaskDraft? = null
        openForm { created = it }
        compose.onNodeWithText("Orca").performScrollTo().performClick()
        compose.onNodeWithText("Orca is not available on ubuntu-01.").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Create task").performScrollTo().performClick()
        assertEquals("tmux", requireNotNull(created).sessionHost)
    }

    @Test
    fun doNotStartASessionGivesNoAssignee() {
        var created: NewTaskDraft? = null
        openForm { created = it }
        compose.onNodeWithText("Do not start a session").performScrollTo().performClick()
        // The button keeps its label.
        compose.onNodeWithText("Create task").performScrollTo().performClick()
        val draft = requireNotNull(created)
        assertNull(draft.assignee)
        assertNull(draft.sessionHost)
        assertNull(draft.sessionOptions)
    }
}
