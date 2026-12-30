package com.agentworkspace.android.ui

import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import com.agentworkspace.control.CardFilter
import com.agentworkspace.control.InboxCard
import com.agentworkspace.control.InboxCards
import com.agentworkspace.control.LastSessionChoices
import com.agentworkspace.control.ScreenStates
import com.agentworkspace.control.TaskPageLayout
import com.agentworkspace.control.TerminalPaneState
import com.agentworkspace.control.ThreadWindow
import com.agentworkspace.control.WorkspaceSnapshot
import com.agentworkspace.shared.merge.WorkspaceView
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.nio.file.Files
import java.nio.file.Path
import java.util.TimeZone

/**
 * The golden screenshots of the Tasks list and the task page (openspec phone-desktop-parity), dark
 * scheme, at a phone (412 dp), a Fold inner screen (840 dp) and a tablet (1240 dp). The tasks are the
 * merge view of the shared fixture `contracts/fixtures/merge/task-rules`. Record them with
 * `task android:screenshots:record`; `task android:screenshots` compares them.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ScreensScreenshotTest {
    @get:Rule
    val compose = createComposeRule()

    private val zone: TimeZone = TimeZone.getDefault()

    /** The card times are in the time zone of the device: a fixed one gives the same image on each computer. */
    @Before
    fun fixedZone() = TimeZone.setDefault(TimeZone.getTimeZone("UTC"))

    @After
    fun deviceZone() = TimeZone.setDefault(zone)

    private val snapshot: WorkspaceSnapshot by lazy {
        val dir = Path.of(requireNotNull(System.getProperty("aw.schema.dir")))
        val json = Json { ignoreUnknownKeys = true }
        val expected = Json.parseToJsonElement(Files.readString(dir.resolve("fixtures/merge/task-rules/expected.json")))
        val view = json.decodeFromJsonElement(WorkspaceView.serializer(), expected.jsonObject.getValue("view"))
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
        )
    }

    private fun tasks(name: String) {
        compose.setContent {
            AwTheme {
                Surface {
                    TasksScreen(
                        snapshot,
                        updates = emptyList(),
                        openTask = null,
                        openItem = null,
                        onOpen = {},
                        onOpenItem = {},
                        onSyncNow = {},
                        nowMs = NOW,
                    ) {}
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    /** The Inbox cards of the shared fixture `contracts/fixtures/merge/inbox-cards` (openspec inbox-mattermost). */
    private val inbox: WorkspaceSnapshot by lazy { inboxFixture("inbox-cards") }

    /** 2 topics, a card of a deleted topic and an invalid card (openspec inbox-topic-agent). */
    private val topics: WorkspaceSnapshot by lazy { inboxFixture("inbox-topics") }

    private fun inboxFixture(name: String): WorkspaceSnapshot {
        val dir = Path.of(requireNotNull(System.getProperty("aw.schema.dir")))
        val expected =
            Json.parseToJsonElement(
                Files.readString(dir.resolve("fixtures/merge/$name/expected.json")),
            )
        val view = expected.jsonObject.getValue("view").jsonObject
        return snapshot.copy(
            cards = InboxCards.fromView(view),
            sources = (view["sources"] as? JsonArray)?.map { it.jsonObject }.orEmpty(),
        )
    }

    /** The health of the collecting device: the topic session `direct` crashed (openspec agent-session-link). */
    private val stoppedTopic =
        Json
            .parseToJsonElement(
                """{"inbox":{"source":"mattermost","triage":"stopped","sessions":[""" +
                    """{"topic":"direct","state":"crashed","cause":"the agent exited"}]}}""",
            ).jsonObject

    private fun inboxList(
        name: String,
        stopped: Boolean = false,
        cards: WorkspaceSnapshot = inbox,
        act: () -> Unit = {},
    ) {
        val shown = if (stopped) cards.copy(health = mapOf("ubuntu-01" to stoppedTopic)) else cards
        compose.setContent {
            CompositionLocalProvider(LocalNowMs provides NOW) {
                AwTheme { Surface { InboxScreen(shown, openCard = null, onOpen = {}, onRun = {}) } }
            }
        }
        act()
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    private fun card(
        name: String,
        shown: WorkspaceSnapshot = inbox,
        select: (InboxCard) -> Boolean = { it.category == "question" },
    ) {
        val question = shown.cards.first(select)
        compose.setContent {
            CompositionLocalProvider(LocalNowMs provides NOW) {
                AwTheme {
                    Surface {
                        CardScreen(
                            card = question,
                            snapshot = shown,
                            onSet = { _, _, _ -> },
                            onProject = {},
                            creating = false,
                            onReply = {},
                            onAsk = {},
                            onCreateTask = {},
                            onOpenTask = {},
                        )
                    }
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    /**
     * The health of the computers with the plugins of awd (openspec agent-session-link): Claude Code with
     * Model and Agent teams; tmux on both, Orca on macbook-pro.
     */
    private val withPlugins: WorkspaceSnapshot by lazy {
        fun health(orca: Boolean) =
            Json
                .parseToJsonElement(
                    """{"agents":[{"name":"claude","label":"Claude Code","options":[""" +
                        """{"key":"model","label":"Model","kind":"choice","choices":[""" +
                        """{"value":"opus","label":"Opus"},{"value":"sonnet","label":"Sonnet"}],"default":"opus"},""" +
                        """{"key":"agent_teams","label":"Agent teams","kind":"boolean","default":false}],""" +
                        """"link":[{"key":"session_id","label":"Claude session"}]}],""" +
                        """"hosts":[{"name":"tmux","label":"tmux","link":[]}""" +
                        (if (orca) """,{"name":"orca","label":"Orca","link":[]}""" else "") + "]}",
                ).jsonObject
        snapshot.copy(health = mapOf("ubuntu-01" to health(false), "macbook-pro" to health(true)))
    }

    /** The last choices of a project with no task of a person: the defaults of the rule. */
    private val choices = LastSessionChoices.of(LastSessionChoices.input(snapshot, "billing-api", emptyList()))

    private fun newTask(name: String) {
        compose.setContent {
            AwTheme {
                Surface { NewTaskScreen(withPlugins, creating = false, loadChoices = { choices }, onCreate = {}) {} }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    private fun startSession(name: String) {
        val task = withPlugins.tasks.first { it.key == "AW-22" }
        compose.setContent {
            AwTheme {
                Surface {
                    StartSessionScreen(task, withPlugins, loadChoices = { choices.copy(device = "macbook-pro") }, {}) {}
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    /** The "Create task" form of an action card with the section "Agent session". */
    private fun cardTaskForm(name: String) {
        val snapshot = inbox.copy(health = withPlugins.health)
        val action = snapshot.cards.first { it.category == "action" && it.tasks.isEmpty() }
        compose.setContent {
            AwTheme {
                Surface {
                    CardScreen(
                        card = action,
                        snapshot = snapshot,
                        onSet = { _, _, _ -> },
                        onProject = {},
                        creating = false,
                        onReply = {},
                        onAsk = {},
                        onCreateTask = {},
                        onOpenTask = {},
                        loadChoices = { choices },
                    )
                }
            }
        }
        compose.onNodeWithText("Create task…").performClick()
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    private fun taskPage(
        name: String,
        inPane: Boolean = false,
        taskKey: String = "AW-7",
    ) {
        val snapshot = withPlugins
        val task = snapshot.tasks.first { it.key == taskKey }
        compose.setContent {
            AwTheme {
                Surface {
                    CompositionLocalProvider(LocalNowMs provides NOW) {
                        TaskScreen(
                            task = task,
                            snapshot = snapshot,
                            nav =
                                TaskPageNavigation(
                                    {},
                                    {},
                                    listOn = false,
                                    onList = {},
                                    onOpenAsPage = if (inPane) ({}) else null,
                                ),
                            loadThread = { _, _ -> ThreadWindow.EMPTY },
                            loadTerminal = { TerminalPaneState(null, null, null) },
                            parts = TaskDetailParts({ _, _, _ -> null }, { emptyList() }, { false }, {}),
                            actions = TaskPageActions({ _, _, _, _ -> }, { _, _ -> }),
                        )
                    }
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun tasksPhone() = tasks("tasks-412dp")

    @Test
    @Config(sdk = [35], qualifiers = "w840dp-h900dp-night-xhdpi")
    fun tasksFold() = tasks("tasks-840dp")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun taskPagePhone() = taskPage("task-page-412dp")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun inboxPhone() = inboxList("inbox-412dp")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun inboxWithAStoppedTopicSession() = inboxList("inbox-stopped-412dp", stopped = true)

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun cardPhone() = card("card-412dp")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun inboxWithTopics() = inboxList("inbox-topics-412dp", cards = topics)

    /** The selection of the Inbox (openspec inbox-mark-read). */
    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun inboxSelection() =
        inboxList("inbox-selected-412dp", cards = topics) {
            for (card in InboxCards.rows(topics.cards, CardFilter()).take(2).withIndex()) {
                val row = compose.onNodeWithText(card.value.title)
                if (card.index == 0) row.performTouchInput { longClick() } else row.performClick()
            }
        }

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun invalidCardPhone() = card("card-invalid-412dp", topics) { it.invalid != null }

    @Test
    @Config(sdk = [35], qualifiers = "w520dp-h900dp-night-xhdpi")
    fun taskPageNextToTheList() = taskPage("task-page-pane-520dp", inPane = true)

    @Test
    @Config(sdk = [35], qualifiers = "w1240dp-h800dp-night-mdpi")
    fun taskPageTablet() = taskPage("task-page-1240dp")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun taskPageWithNoSession() = taskPage("no-session-412dp", taskKey = "AW-22")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h2200dp-night-xxhdpi")
    fun cardTaskFormPhone() = cardTaskForm("card-create-task-412dp")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h1400dp-night-xxhdpi")
    fun newTaskPhone() = newTask("new-task-412dp")

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h1100dp-night-xxhdpi")
    fun startSessionPhone() = startSession("start-session-412dp")

    private companion object {
        /** A fixed now of the fixture: 2026-11-22T15:20:00Z, 7 minutes after the newest task event. */
        const val NOW = 1_795_360_800_000L

        init {
            check(TaskPageLayout.CONTENT_MAX_DP == 840)
            check(ScreenStates.ARCHIVED_GROUP == "archived")
        }
    }
}
