package com.agentworkspace.android.ui

import androidx.compose.material3.Text
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertTouchHeightIsEqualTo
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import com.agentworkspace.control.SessionCard
import com.agentworkspace.engine.NetworkChoice
import com.agentworkspace.engine.WorkspaceNetwork
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * One button style (openspec phone-desktop-parity, "Compact phone components"): the buttons of
 * Compact.kt are 36 dp high, as on the desktop, with a touch target of 48 dp.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w412dp-h900dp-xxhdpi")
class ControlHeightTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun buttonsAre36DpWithA48DpTouchTarget() {
        compose.setContent {
            AwTheme {
                androidx.compose.foundation.layout.Row {
                    Button(onClick = {}) { Text("New task") }
                    OutlinedButton(onClick = {}) { Text("Show list") }
                    TextButton(onClick = {}) { Text("Show more") }
                }
            }
        }
        for (label in listOf("New task", "Show list", "Show more")) {
            val button = compose.onNodeWithText(label, useUnmergedTree = false)
            button.assertHeightIsEqualTo(36.dp)
            button.assertTouchHeightIsEqualTo(48.dp)
        }
    }

    /** The buttons of the card "Session stopped" (openspec agent-session-link) have one height in their row. */
    @Test
    fun theButtonsOfTheSessionCardAre36Dp() {
        compose.setContent {
            AwTheme {
                SessionCardView(
                    SessionCard.Stopped("ubuntu-01", "the agent exited", "s1", null),
                    SessionActions({}, {}, {}),
                )
            }
        }
        for (label in listOf("Resume session", "Start new session…")) {
            compose.onNodeWithText(label).assertHeightIsEqualTo(36.dp)
        }
    }

    /**
     * The message box with "Attach" (openspec image-attachments): the field, Attach and Send have one
     * height of 36 dp and one top in their row, and Attach keeps a touch target of 48 dp. Before the
     * fix, Send was 6 dp higher than the field: the buttons have a touch target of 48 dp.
     */
    @Test
    fun theMessageRowWithAttachHasOneHeight() {
        compose.setContent {
            AwTheme {
                MessageField(
                    value = "Fix this layout",
                    onValueChange = {},
                    label = "To claude@ubuntu-01",
                    onSend = {},
                    images = ImageBox(AttachmentDraft(), {}, {}),
                )
            }
        }
        val field = compose.onNodeWithContentDescription("To claude@ubuntu-01")
        val attach = compose.onNodeWithContentDescription("Attach")
        val send = compose.onNodeWithText("Send")
        for (node in listOf(field, attach, send)) node.assertHeightIsEqualTo(36.dp)
        attach.assertTouchHeightIsEqualTo(48.dp)
        val top = field.getUnclippedBoundsInRoot().top
        assertEquals(top, attach.getUnclippedBoundsInRoot().top)
        assertEquals(top, send.getUnclippedBoundsInRoot().top)
    }

    /** The ask row of an Inbox card: the field, Attach and Send have one height and one top. */
    @Test
    fun theAskRowWithAttachHasOneHeight() {
        compose.setContent {
            AwTheme {
                androidx.compose.material3.Surface {
                    androidx.compose.foundation.layout.Row(
                        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                    ) {
                        OutlinedTextField(
                            "Is this the error?",
                            {},
                            modifier =
                                androidx.compose.ui.Modifier
                                    .weight(1f),
                        )
                        AttachButton(ImageBox(AttachmentDraft(), {}, {}))
                        Button(onClick = {}) { Text("Send") }
                    }
                }
            }
        }
        val field = compose.onNodeWithText("Is this the error?")
        val attach = compose.onNodeWithContentDescription("Attach")
        val send = compose.onNodeWithText("Send")
        for (node in listOf(field, attach, send)) node.assertHeightIsEqualTo(36.dp)
        val top = send.getUnclippedBoundsInRoot().top
        assertEquals(top, attach.getUnclippedBoundsInRoot().top)
        assertEquals(top, field.getUnclippedBoundsInRoot().top)
    }

    /** The "Change" buttons of the Relay and Discovery rows (openspec sync-relay-discovery). */
    @Test
    fun theChangeButtonsOfTheNetworkRowsAre36Dp() {
        compose.setContent { AwTheme { NetworkRows(WorkspaceNetwork(), onSave = {}) } }
        val buttons = compose.onAllNodesWithText("Change")
        assertEquals(2, buttons.fetchSemanticsNodes().size)
        for (index in 0..1) buttons[index].assertHeightIsEqualTo(36.dp)
    }

    /** The Address field of the Discovery dialog is 36 dp (its body: no text field in a Robolectric dialog). */
    @Test
    fun theAddressFieldOfTheDiscoveryDialogIs36Dp() {
        compose.setContent {
            AwTheme {
                NetworkDialogBody {
                    DiscoveryChoices(NetworkChoice.OWN, {}, "https://203.0.113.10:8443/", {}, null)
                }
            }
        }
        compose.onNodeWithText("https://203.0.113.10:8443/").assertHeightIsEqualTo(36.dp)
    }

    /** "Cancel" and "Save" of the Relay dialog have one height. */
    @Test
    fun theButtonsOfTheRelayDialogAre36Dp() {
        compose.setContent { AwTheme { RelayDialog(WorkspaceNetwork(), onClose = {}, onSave = {}) } }
        for (label in listOf("Cancel", "Save")) {
            compose.onNodeWithText(label).assertHeightIsEqualTo(36.dp)
        }
    }

    @Test
    fun aOneLineFieldIs36Dp() {
        compose.setContent {
            AwTheme {
                ControlField(value = "claude@ubuntu-01", onValueChange = {}, singleLine = true)
            }
        }
        compose.onNodeWithText("claude@ubuntu-01").assertHeightIsEqualTo(36.dp)
    }
}
