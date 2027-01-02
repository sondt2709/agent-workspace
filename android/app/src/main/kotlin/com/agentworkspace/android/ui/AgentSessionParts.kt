package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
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
import androidx.compose.ui.unit.dp
import com.agentworkspace.control.AgentSessionDraft
import com.agentworkspace.control.AgentSessionForm
import com.agentworkspace.control.AgentSessionView
import com.agentworkspace.control.PluginOption
import com.agentworkspace.control.ResolvedSession
import com.agentworkspace.control.SessionCard
import com.agentworkspace.control.SessionChoices
import com.agentworkspace.control.SessionOptionTexts
import com.agentworkspace.control.SessionOptionsDraft
import com.agentworkspace.control.SessionStart
import com.agentworkspace.control.TaskActions
import com.agentworkspace.control.Texts
import com.agentworkspace.control.WorkspaceSnapshot
import com.agentworkspace.control.WorktreeRule
import com.agentworkspace.shared.merge.SessionOptions
import com.agentworkspace.shared.merge.TaskView
import kotlinx.serialization.json.JsonPrimitive

// The section "Agent session" on the phone (openspec agent-session-link, docs/design.md 8.4 to 8.6):
// the fields of New task and Start session, the Start session screen, the Activity card and the group
// "Agent session" of the properties. The rules are in android/control (AgentSessionForm, AgentSessionView).

/**
 * The fields of the section: with [startChoice] the radio "Start a session now" or "Do not start a
 * session" first (New task); then Agent, Device, Runs in, Works in, Permissions and the options of the
 * agent plugin, from the health of the selected device ([resolved]).
 */
@Composable
fun AgentSessionFields(
    resolved: ResolvedSession,
    projectMode: String?,
    project: String?,
    snapshot: WorkspaceSnapshot,
    onChange: (AgentSessionDraft) -> Unit,
    startChoice: Boolean,
) {
    val draft = resolved.draft
    var hostProblem by remember(project) { mutableStateOf<String?>(null) }

    // A selected Orca goes back to tmux when the device cannot use it.
    fun setHost(next: AgentSessionDraft) {
        val checked = AgentSessionForm.checkHost(snapshot, project, next)
        hostProblem = checked.problem
        onChange(checked.draft)
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (startChoice) {
            Column(Modifier.selectableGroup()) {
                RadioRow("Start a session now", draft.start) { onChange(draft.copy(start = true)) }
                RadioRow("Do not start a session", !draft.start) { onChange(draft.copy(start = false)) }
            }
        }
        if (startChoice && !draft.start) return@Column
        if (resolved.devices.isEmpty()) {
            Text("The project has no computer.", style = MaterialTheme.typography.bodyMedium, color = muted())
            return@Column
        }
        ChipGroup("Agent", resolved.offer.agents.map { it.name to it.label }, draft.agent) {
            onChange(draft.copy(agent = it))
        }
        ChipGroup("Device", resolved.devices.map { it to it }, draft.device) { setHost(draft.copy(device = it)) }
        if (resolved.offer.stale) Text("No recent update", style = MaterialTheme.typography.bodySmall, color = muted())
        ChipGroup("Runs in", AgentSessionForm.RUNS_IN, draft.host) { setHost(draft.copy(host = it)) }
        hostProblem?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
        }
        WorksIn(draft, WorktreeRule.available(snapshot.health[draft.device], project), onChange)
        Text("Permissions", style = MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = draft.options.permissionMode == null,
                onClick = { onChange(draft.copy(options = draft.options.copy(permissionMode = null))) },
                label = { Text(SessionOptionTexts.projectDefaultLabel(projectMode)) },
            )
            for (m in SessionOptionTexts.MODES) {
                FilterChip(
                    selected = m == draft.options.permissionMode,
                    onClick = { onChange(draft.copy(options = draft.options.copy(permissionMode = m))) },
                    label = { Text(SessionOptionTexts.modeLabel(m)) },
                )
            }
        }
        for (option in resolved.agent.options) AgentOption(option, draft, onChange)
        for (warning in SessionOptionTexts.warnings(draft.options, projectMode)) {
            Text(warning, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
        }
    }
}

/** "Works in": the separate worktree, the project checkout with its branch switch, or another folder. */
@Composable
private fun WorksIn(
    draft: AgentSessionDraft,
    worktreeAvailable: Boolean,
    onChange: (AgentSessionDraft) -> Unit,
) {
    val options = draft.options

    fun set(o: SessionOptionsDraft) = onChange(draft.copy(options = o))
    Text("Works in", style = MaterialTheme.typography.labelLarge)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for (w in SessionOptionTexts.WORK_IN) {
            FilterChip(
                selected = w == options.workIn,
                onClick = { set(options.copy(workIn = w)) },
                label = { Text(SessionOptionTexts.workInLabel(w)) },
                enabled = w != SessionOptions.WORKTREE || worktreeAvailable,
            )
        }
    }
    if (!worktreeAvailable) {
        Text(SessionOptionTexts.NO_COMMIT_HINT, style = MaterialTheme.typography.bodySmall, color = muted())
    }
    if (options.workIn == SessionOptions.CHECKOUT) {
        SwitchLine(SessionOptionTexts.SWITCH_BRANCH, options.switchBranch) { set(options.copy(switchBranch = it)) }
    }
    if (options.workIn == SessionOptions.FOLDER) {
        OutlinedTextField(
            value = options.folder,
            onValueChange = { set(options.copy(folder = it)) },
            label = { Text("Folder") },
            placeholder = { Text("/work/billing-api") },
            isError = options.folder.isNotBlank() && !options.folder.trim().startsWith("/"),
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** One option of the agent plugin: a switch for a boolean, chips for a choice. */
@Composable
private fun AgentOption(
    option: PluginOption,
    draft: AgentSessionDraft,
    onChange: (AgentSessionDraft) -> Unit,
) {
    val value = option.valueOf(draft.options.agentOptions[option.key])

    fun set(v: JsonPrimitive) =
        onChange(
            draft.copy(options = draft.options.copy(agentOptions = draft.options.agentOptions + (option.key to v))),
        )
    if (option.kind == PluginOption.BOOLEAN) {
        SwitchLine(option.label, value.content == "true") { set(JsonPrimitive(it)) }
    } else {
        ChipGroup(option.label, option.choices.map { it.value to it.label }, value.content) { set(JsonPrimitive(it)) }
    }
}

/** A label and one chip for each choice (value, label). */
@Composable
private fun ChipGroup(
    label: String,
    choices: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit,
) {
    Text(label, style = MaterialTheme.typography.labelLarge)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((value, text) in choices) {
            FilterChip(selected = value == selected, onClick = { onSelect(value) }, label = { Text(text) })
        }
    }
}

@Composable
private fun RadioRow(
    label: String,
    selected: Boolean,
    onSelect: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = TouchHeight)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onSelect),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RadioButton(selected = selected, onClick = null)
        Text(label, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(start = 12.dp))
    }
}

/** A row with a label and a switch; the whole row toggles. */
@Composable
private fun SwitchLine(
    label: String,
    checked: Boolean,
    onChange: (Boolean) -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .toggleable(value = checked, role = Role.Switch, onValueChange = onChange),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        Switch(checked = checked, onCheckedChange = null)
    }
}

/** A section title of a form: "Task" or "Agent session". */
@Composable
fun FormSection(title: String) {
    Text(title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 8.dp))
}

/**
 * Start session (openspec agent-session-link): the fields of the section with the last choices of
 * the project, and the buttons Cancel and "Start session". "Start session…" and "Start new session…"
 * open it.
 */
@Composable
fun StartSessionScreen(
    task: TaskView,
    snapshot: WorkspaceSnapshot,
    loadChoices: suspend (String?) -> SessionChoices,
    onStart: (SessionStart) -> Unit,
    onCancel: () -> Unit,
) {
    var draft by remember(task.id) { mutableStateOf<AgentSessionDraft?>(null) }
    LaunchedEffect(task.id) {
        if (draft ==
            null
        ) {
            draft = AgentSessionDraft.of(loadChoices(task.project)).copy(start = true)
        }
    }
    val resolved = draft?.let { AgentSessionForm.resolve(snapshot, task.project, it) }
    val projectMode = snapshot.projects.firstOrNull { it.slug == task.project }?.permissionMode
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
            Text("Start session", style = MaterialTheme.typography.titleLarge)
            Text(
                "${Texts.taskLabel(task.id, task.key)} · ${task.title.orEmpty()}",
                style = MaterialTheme.typography.bodyMedium,
                color = muted(),
            )
            if (resolved != null) {
                AgentSessionFields(resolved, projectMode, task.project, snapshot, { draft = it }, startChoice = false)
            }
        }
        val start = resolved?.draft?.sessionStart()
        ActionBar(onCancel) {
            Button(enabled = start != null, onClick = { start?.let(onStart) }) { Text("Start session") }
        }
    }
}

/** The pinned action bar of a form: Cancel and the main action at the end. */
@Composable
fun ActionBar(
    onCancel: () -> Unit,
    main: @Composable () -> Unit,
) {
    HorizontalDivider()
    Surface(tonalElevation = 3.dp, modifier = Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .widthIn(max = MaxContentWidth)
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(onClick = onCancel) { Text("Cancel") }
            main()
        }
    }
}

/** The actions of the agent session of a task: Start session…, Resume session and Stop. */
class SessionActions(
    val onStart: () -> Unit,
    val onResume: () -> Unit,
    val onStop: () -> Unit,
)
