package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import com.agentworkspace.control.LinkedFolderRow
import com.agentworkspace.control.NetworkTexts
import com.agentworkspace.control.PushState
import com.agentworkspace.engine.EngineState
import com.agentworkspace.engine.NetworkChoice
import com.agentworkspace.engine.WorkspaceNetwork
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The golden screenshots of the Relay and Discovery rows of Devices and of their dialogs (openspec
 * sync-relay-discovery), dark scheme, at a phone (412 dp).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@OptIn(ExperimentalRoborazziApi::class)
class NetworkScreenshotTest {
    @get:Rule
    val compose = createComposeRule()

    private fun devices(
        name: String,
        network: WorkspaceNetwork,
        linkedFolders: List<LinkedFolderRow> = emptyList(),
    ) {
        compose.setContent {
            AwTheme {
                Surface {
                    DevicesScreen(
                        devices = emptyList(),
                        engine = EngineState.RUNNING,
                        push = PushState.ON,
                        battery = false,
                        issues = 0,
                        syncing = false,
                        syncText = null,
                        syncthingTag = "v2.1.7",
                        onBattery = {},
                        onSyncNow = {},
                        onAddCredential = {},
                        onPair = {},
                        network = network,
                        linkedFolders = linkedFolders,
                    )
                }
            }
        }
        compose.onRoot().captureRoboImage("src/test/screenshots/$name.png")
    }

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun devicesWithNoServer() = devices("devices-network-none-412dp", WorkspaceNetwork())

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun devicesWithOwnServers() =
        devices(
            "devices-network-own-412dp",
            WorkspaceNetwork(NetworkChoice.OWN, NetworkChoice.OWN, "https://203.0.113.10:8443/"),
        )

    /** The section "Linked folders" (openspec knowledge-linked-folders). */
    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h900dp-night-xxhdpi")
    fun devicesWithLinkedFolders() =
        devices(
            "devices-linked-folders-412dp",
            WorkspaceNetwork(),
            listOf(
                LinkedFolderRow("a", "team-notes", listOf("macbook-pro: Synced", "ubuntu-01: Syncing")),
                LinkedFolderRow("b", "runbooks", listOf("macbook-pro: Folder missing", "ubuntu-01: Synced")),
            ),
        )

    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h1600dp-night-xxhdpi")
    fun relayDialogWithTheSteps() {
        compose.setContent {
            AwTheme { RelayDialog(WorkspaceNetwork(relay = NetworkChoice.OWN), onClose = {}, onSave = {}) }
        }
        compose.onNodeWithText(NetworkTexts.RUN_RELAY).performClick()
        compose.waitForIdle()
        captureScreenRoboImage("src/test/screenshots/relay-dialog-412dp.png")
    }

    /** The body of the Discovery dialog (Robolectric never gets idle with a text field in a dialog window). */
    @Test
    @Config(sdk = [35], qualifiers = "w412dp-h1000dp-night-xxhdpi")
    fun discoveryChoicesWithABadAddress() {
        compose.setContent {
            AwTheme {
                Surface {
                    NetworkDialogBody(Modifier.padding(24.dp)) {
                        val address = "http://203.0.113.10/"
                        DiscoveryChoices(
                            NetworkChoice.OWN,
                            {},
                            address,
                            {},
                            NetworkTexts.addressProblem(NetworkChoice.OWN, address),
                        )
                    }
                }
            }
        }
        compose.onNodeWithText(NetworkTexts.ADDRESS_PROBLEM).assertExists()
        compose.onNodeWithText(NetworkTexts.RUN_DISCOVERY).performClick()
        compose.onRoot().captureRoboImage("src/test/screenshots/discovery-choices-412dp.png")
    }
}
