package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextFieldLabelPosition
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.editableText
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.agentworkspace.android.R
import com.agentworkspace.control.AgentSessionDraft
import com.agentworkspace.control.AgentSessionForm
import com.agentworkspace.control.NewTaskChoices
import com.agentworkspace.control.NewTaskDraft
import com.agentworkspace.control.ScreenStates
import com.agentworkspace.control.SessionChoices
import com.agentworkspace.control.Texts
import com.agentworkspace.control.WorkspaceSnapshot

/**
 * New task (docs/workflow.md 4.1, openspec agent-session-link) with the 2 sections of the desktop New
 * task: "Task" (the first message, the title, the project, the test server, the parent task and the
 * credential names) and "Agent session" (the radio choice, then the agent fields). Each field starts
 * with the last choices of the project, and a project change loads them again. The main button is
 * always "Create task".
 */
@Composable
fun NewTaskScreen(
    snapshot: WorkspaceSnapshot,
    creating: Boolean,
    loadChoices: suspend (String?) -> SessionChoices,
    onCreate: (NewTaskDraft) -> Unit,
    /** The images of the first message (openspec image-attachments), or null. */
    images: ImageBox? = null,
    onCancel: () -> Unit,
) {
    var project by rememberSaveable { mutableStateOf(snapshot.openProjects.firstOrNull()?.slug) }
    var message by rememberSaveable { mutableStateOf("") }
    var title by rememberSaveable { mutableStateOf("") }
    // The choices of one project: another project starts with its own last choices, so the form never
    // sends a test server or a parent that it does not show (android-ui M4).
    var testServer by remember(project) { mutableStateOf<String?>(null) }
    var parent by remember(project) { mutableStateOf<String?>(null) }
    var credentials by remember { mutableStateOf(listOf<String>()) }
    var session by remember(project) { mutableStateOf<AgentSessionDraft?>(null) }
    LaunchedEffect(project) {
        val choices = loadChoices(project)
        if (session == null) {
            session = AgentSessionDraft.of(choices)
            testServer = choices.testServer
            credentials = choices.credentials
        }
    }
    val resolved = session?.let { AgentSessionForm.resolve(snapshot, project, it) }
    val projectMode = snapshot.projects.firstOrNull { it.slug == project }?.permissionMode
    val servers = ScreenStates.testServers(snapshot, project)
    // The form scrolls above a pinned action bar, so "Create task" shows with no scroll (prc-16). The
    // root of the app keeps the bar above the keyboard (openspec task-review-layout).
    Column(Modifier.fillMaxSize()) {
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(16.dp)
                .widthIn(max = MaxContentWidth),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("New task", style = MaterialTheme.typography.titleLarge)
            FormSection("Task")
            OutlinedTextField(
                value = message,
                onValueChange = { message = it },
                label = { Text("First message") },
                minLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
            images?.let { box ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AttachButton(box)
                    AttachmentChips(box.draft, Modifier.weight(1f))
                }
            }
            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("Title") },
                placeholder = { Text(Texts.titleFromFirstMessage(message)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Text("Project", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (p in snapshot.openProjects) {
                    FilterChip(selected = p.slug == project, onClick = { project = p.slug }, label = { Text(p.slug) })
                }
            }
            if (snapshot.openProjects.isEmpty()) Text("Add a project first on a computer.")
            ChoiceMenu(
                label = "Parent task",
                choices = NewTaskChoices.parentChoices(snapshot, project),
                selected = parent,
                onSelect = { parent = it },
            )
            Text("Test server", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = testServer == null, onClick = { testServer = null }, label = { Text("None") })
                for (server in servers) {
                    FilterChip(
                        selected = testServer == server,
                        onClick = { testServer = server },
                        label = { Text(server) },
                    )
                }
            }
            CredentialChips(NewTaskChoices.credentialNames(snapshot), credentials) { credentials = it }
            FormSection("Agent session")
            if (resolved != null) {
                AgentSessionFields(resolved, projectMode, project, snapshot, { session = it }, startChoice = true)
            }
        }
        ActionBar(onCancel) {
            val start = resolved?.draft?.takeIf { it.start }
            Button(
                enabled = resolved != null && NewTaskDraft.canCreate(project, message, creating),
                onClick = {
                    onCreate(
                        NewTaskDraft(
                            project = project.orEmpty(),
                            firstMessage = message,
                            assignee = start?.assignee,
                            testServer = testServer,
                            credentials = credentials,
                            parent = parent,
                            sessionOptions = start?.options,
                            sessionHost = start?.sessionStart()?.sessionHost,
                            title = title,
                        ),
                    )
                },
            ) { Text("Create task") }
        }
    }
}

/** One choice of a list, with "None": an outlined button that opens a menu (the desktop select). */
@Composable
private fun ChoiceMenu(
    label: String,
    choices: List<Pair<String, String>>,
    selected: String?,
    onSelect: (String?) -> Unit,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    Text(label, style = MaterialTheme.typography.labelLarge)
    Box {
        OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) {
            Text(
                choices.firstOrNull { it.first == selected }?.second ?: "None",
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            AwIcon(R.drawable.ic_expand, null)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text("None") }, onClick = {
                onSelect(null)
                open = false
            })
            for ((id, text) in choices) {
                DropdownMenuItem(text = { Text(text, maxLines = 2, overflow = TextOverflow.Ellipsis) }, onClick = {
                    onSelect(id)
                    open = false
                })
            }
        }
    }
}

/**
 * The credential names as chips: the names that the workspace uses, and a field to add another
 * name. Names only: the values stay encrypted on the implementing devices.
 */
@Composable
private fun CredentialChips(
    known: List<String>,
    selected: List<String>,
    onChange: (List<String>) -> Unit,
) {
    var other by rememberSaveable { mutableStateOf("") }
    Text("Credentials", style = MaterialTheme.typography.labelLarge)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for (name in (known + selected).distinct()) {
            val on = name in selected
            FilterChip(
                selected = on,
                onClick = { onChange(if (on) selected - name else selected + name) },
                label = { Text(name) },
            )
        }
    }
    // The field has its label above it: the button aligns with the field.
    Row(verticalAlignment = Alignment.Bottom) {
        OutlinedTextField(
            value = other,
            onValueChange = { other = it.lowercase().trim() },
            label = { Text("Another name, for example github-token") },
            singleLine = true,
            modifier = Modifier.weight(1f),
        )
        TextButton(enabled = other.isNotBlank(), onClick = {
            if (other !in selected) onChange(selected + other)
            other = ""
        }) { Text("Add") }
    }
}

/**
 * Add or replace a credential (docs/phase-1.md 10.2): the phone seals the value to the paired
 * computers and cannot read it again. The value is never shown again, logged or saved in the state.
 */
@Composable
fun CredentialScreen(
    available: Boolean,
    onAdd: (name: String, value: CharArray) -> Unit,
    onCancel: () -> Unit,
) {
    var name by rememberSaveable { mutableStateOf("") }
    // Not saveable: the value must not go to the saved instance state.
    val value = remember { TextFieldState() }
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp)
            .widthIn(max = MaxContentWidth),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Add credential", style = MaterialTheme.typography.headlineSmall)
        Text(
            if (available) {
                "The phone seals the value to your paired computers. After this, the phone cannot read it."
            } else {
                "Credential add needs a paired computer. Pair this phone first."
            },
        )
        OutlinedTextField(
            value = name,
            onValueChange = { name = it.lowercase() },
            label = { Text("Name, for example github-token") },
            singleLine = true,
            enabled = available,
            modifier = Modifier.fillMaxWidth(),
        )
        // Accessibility services get only the masked value: the secure field gives them the clear text
        // (fix list 0-37). The outer semantics of the same node replace its editable text.
        val masked = AnnotatedString(MASK.toString().repeat(value.text.length))
        // The label above the field and 48 dp, as the other fields (openspec task-review-layout).
        OutlinedSecureTextField(
            state = value,
            labelPosition = TextFieldLabelPosition.Above(),
            label = { Text("Value", style = MaterialTheme.typography.labelMedium) },
            textStyle = MaterialTheme.typography.bodyMedium,
            shape = CompactShape,
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 15.dp),
            enabled = available,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
            modifier = Modifier.fillMaxWidth().semantics { editableText = masked },
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(enabled = available && name.isNotBlank() && value.text.isNotEmpty(), onClick = {
                val chars = CharArray(value.text.length) { value.text[it] }
                value.clearText()
                onAdd(name, chars)
            }) { Text("Seal and add") }
            TextButton(onClick = onCancel) { Text("Cancel") }
        }
    }
}

/** The mask character of a secret value, as on the screen. */
private const val MASK = '\u2022'
