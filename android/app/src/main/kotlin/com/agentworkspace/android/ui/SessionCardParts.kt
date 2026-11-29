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

// The agent session of a task on the phone (openspec agent-session-link, docs/design.md 8.6): the
// Activity card "No agent session" or "Session stopped", and the group "Agent session" of the properties.

/**
 * The Activity card: "No agent session" with "Start session…", or "Session stopped on <device>:
 * <cause>" with "Resume session" and "Start new session…".
 */
@Composable
fun SessionCardView(
    card: SessionCard,
    actions: SessionActions,
) {
    Card(
        modifier = Modifier.listCard(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            when (card) {
                SessionCard.None -> {
                    Text("No agent session", style = MaterialTheme.typography.titleSmall)
                    Button(onClick = actions.onStart) { Text("Start session…") }
                }

                is SessionCard.Stopped -> {
                    Text(card.title, style = MaterialTheme.typography.titleSmall)
                    card.resetLine?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (card.session != null) Button(onClick = actions.onResume) { Text("Resume session") }
                        OutlinedButton(onClick = actions.onStart) { Text("Start new session…") }
                    }
                }
            }
        }
    }
}

/**
 * The group "Agent session" of the properties: the rows of [AgentSessionView.rows], then the actions.
 * A running session has Stop; a stopped session has "Resume session" and "Start new session…"; a task
 * with no session has "Start session…".
 */
internal fun LazyListScope.agentSessionItems(
    task: TaskView,
    snapshot: WorkspaceSnapshot,
    actions: SessionActions,
) {
    item(key = "session-group") { SectionHeader("Agent session") }
    items(AgentSessionView.rows(task, snapshot), key = { "session-${it.label}" }) { FieldRow(it.label, it.value) }
    item(key = "session-actions") { SessionGroupActions(task, actions) }
}

@Composable
private fun SessionGroupActions(
    task: TaskView,
    actions: SessionActions,
) {
    var confirm by rememberSaveable(task.id) { mutableStateOf(false) }
    val running = TaskActions.canStop(task)
    FlowRow(
        Modifier.fillMaxWidth().widthIn(max = MaxContentWidth).padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (running) OutlinedButton(onClick = { confirm = true }) { Text("Stop") }
        if (AgentSessionView.canResume(task)) Button(onClick = actions.onResume) { Text("Resume session") }
        if (!running && AgentSessionView.canStart(task)) {
            OutlinedButton(onClick = actions.onStart) {
                Text(if (task.session == null) "Start session…" else "Start new session…")
            }
        }
    }
    if (confirm && running) ConfirmDialog(TaskActions.stopConfirm(task), { confirm = false }, actions.onStop)
}
