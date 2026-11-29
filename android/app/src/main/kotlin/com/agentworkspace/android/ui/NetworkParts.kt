package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.agentworkspace.android.R
import com.agentworkspace.control.NetworkOption
import com.agentworkspace.control.NetworkTexts
import com.agentworkspace.control.SetupStep
import com.agentworkspace.engine.NetworkChoice
import com.agentworkspace.engine.WorkspaceNetwork

/**
 * The Relay and Discovery rows of Devices for the workspace that the screens show (openspec
 * sync-relay-discovery), each with its choice and "Change". With both choices none, one line says
 * that only devices on the same network sync.
 */
@Composable
fun NetworkRows(
    network: WorkspaceNetwork,
    onSave: (WorkspaceNetwork) -> Unit,
) {
    var dialog by remember { mutableStateOf<String?>(null) }
    when (dialog) {
        NetworkTexts.RELAY -> {
            RelayDialog(network, onClose = { dialog = null }) {
                dialog = null
                onSave(it)
            }
        }

        NetworkTexts.DISCOVERY -> {
            DiscoveryDialog(network, onClose = { dialog = null }) {
                dialog = null
                onSave(it)
            }
        }
    }
    Column {
        NetworkRow(NetworkTexts.RELAY, NetworkTexts.relayLabel(network.relay)) { dialog = NetworkTexts.RELAY }
        NetworkRow(NetworkTexts.DISCOVERY, NetworkTexts.discoveryValue(network)) { dialog = NetworkTexts.DISCOVERY }
        if (NetworkTexts.sameNetworkOnly(network)) {
            Text(
                NetworkTexts.SAME_NETWORK,
                style = MaterialTheme.typography.bodySmall,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
            )
        }
    }
}

@Composable
private fun NetworkRow(
    title: String,
    value: String,
    onChange: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(value, style = MaterialTheme.typography.bodySmall)
        }
        OutlinedButton(onClick = onChange) { Text("Change") }
    }
}

@Composable
fun RelayDialog(
    network: WorkspaceNetwork,
    onClose: () -> Unit,
    onSave: (WorkspaceNetwork) -> Unit,
) {
    var choice by remember { mutableStateOf(network.relay) }
    NetworkDialog(
        title = NetworkTexts.RELAY,
        onClose = onClose,
        onSave = { onSave(NetworkTexts.withRelay(network, choice)) },
    ) {
        Choices(NetworkTexts.RELAY_OPTIONS, choice) { choice = it }
        if (choice == NetworkChoice.OWN) {
            Text(NetworkTexts.PHONE_OWN_RELAY, style = MaterialTheme.typography.bodyMedium)
        }
        Steps(NetworkTexts.RUN_RELAY, NetworkTexts.RELAY_STEPS)
    }
}

@Composable
fun DiscoveryDialog(
    network: WorkspaceNetwork,
    onClose: () -> Unit,
    onSave: (WorkspaceNetwork) -> Unit,
) {
    var choice by remember { mutableStateOf(network.discovery) }
    var address by remember { mutableStateOf(network.discoveryAddress.orEmpty()) }
    var tried by remember { mutableStateOf(false) }
    val problem =
        NetworkTexts.addressProblem(choice, address)
            ?: NetworkTexts.ADDRESS_PROBLEM.takeIf { tried && choice == NetworkChoice.OWN && address.isBlank() }
    NetworkDialog(
        title = NetworkTexts.DISCOVERY,
        onClose = onClose,
        onSave = {
            tried = true
            NetworkTexts.withDiscovery(network, choice, address)?.let(onSave)
        },
    ) {
        DiscoveryChoices(choice, { choice = it }, address, { address = it }, problem)
    }
}

/**
 * The choices of the Discovery dialog and the Address field of an own server. It is apart from the
 * dialog for the JVM tests: Robolectric never gets idle with a text field in a dialog window.
 */
@Composable
fun DiscoveryChoices(
    choice: NetworkChoice,
    onChoice: (NetworkChoice) -> Unit,
    address: String,
    onAddress: (String) -> Unit,
    problem: String?,
) {
    Choices(NetworkTexts.DISCOVERY_OPTIONS, choice, onChoice)
    if (choice == NetworkChoice.OWN) {
        OutlinedTextField(
            value = address,
            onValueChange = onAddress,
            modifier = Modifier.fillMaxWidth(),
            label = { Text(NetworkTexts.ADDRESS) },
            placeholder = { Text(NetworkTexts.ADDRESS_PLACEHOLDER) },
            supportingText = problem?.let { { Text(it) } },
            isError = problem != null,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
            singleLine = true,
        )
    }
    Steps(NetworkTexts.RUN_DISCOVERY, NetworkTexts.DISCOVERY_STEPS)
}

/** The frame of both dialogs: the content, the privacy text, "Cancel" and "Save". */
@Composable
private fun NetworkDialog(
    title: String,
    onClose: () -> Unit,
    onSave: () -> Unit,
    content: @Composable () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(title) },
        text = { NetworkDialogBody(Modifier.verticalScroll(rememberScrollState()), content) },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
        confirmButton = { Button(onClick = onSave) { Text("Save") } },
    )
}

/** The body of both dialogs: the choices, then the privacy text. */
@Composable
fun NetworkDialogBody(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        content()
        Text(NetworkTexts.PRIVACY, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun Choices(
    options: List<NetworkOption>,
    selected: NetworkChoice,
    onSelect: (NetworkChoice) -> Unit,
) {
    Column(Modifier.selectableGroup()) {
        for (option in options) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = TouchHeight)
                    .selectable(
                        selected = option.choice == selected,
                        role = Role.RadioButton,
                        onClick = { onSelect(option.choice) },
                    ),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                RadioButton(selected = option.choice == selected, onClick = null)
                Column(Modifier.padding(start = 12.dp)) {
                    Text(option.label, style = MaterialTheme.typography.bodyLarge)
                    Text(option.description, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}

/** "Run your own relay" or "Run your own discovery server": closed at first, then the numbered steps. */
@Composable
private fun Steps(
    title: String,
    steps: List<SetupStep>,
) {
    var open by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = TouchHeight)
                .toggleable(value = open, role = Role.Button, onValueChange = { open = it }),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            Row(Modifier.rotate(if (open) EXPANDED_DEGREES else 0f)) { AwIcon(R.drawable.ic_expand, null) }
        }
        if (open) {
            steps.forEachIndexed { index, step ->
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("${index + 1}. ${step.text}", style = MaterialTheme.typography.bodyMedium)
                    step.code?.let { code ->
                        Surface(color = MaterialTheme.colorScheme.surfaceVariant, shape = CompactShape) {
                            SelectionContainer {
                                Text(
                                    code,
                                    modifier = Modifier.fillMaxWidth().padding(8.dp),
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = MonoFont,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private const val EXPANDED_DEGREES = 180f
