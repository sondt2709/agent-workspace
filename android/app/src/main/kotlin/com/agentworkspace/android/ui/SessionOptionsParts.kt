package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.agentworkspace.control.ScreenStates
import com.agentworkspace.control.SessionOptionRows
import com.agentworkspace.control.SessionOptionTexts
import com.agentworkspace.control.SessionOptionsDraft
import com.agentworkspace.control.WorkspaceSnapshot
import com.agentworkspace.control.WorktreeRule
import com.agentworkspace.shared.merge.SessionOptions
import com.agentworkspace.shared.merge.TaskView

// The session options on the phone (openspec session-options): the chips of the task header and the
// rows of the Session view. The fields of New task and Start session are in AgentSessionParts.kt.

/** The chips of the task header: a red "Skips permissions" and "Agent teams". */
@Composable
fun SessionOptionChips(
    task: TaskView,
    projectMode: String?,
) {
    val skips = SessionOptionRows.skipsPermissions(task, projectMode)
    val teams = SessionOptionRows.agentTeams(task, projectMode)
    if (!skips && !teams) return
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        // State chips of the desktop (24 dp), not Material chips: they are labels, not buttons.
        if (skips) StateChip(SessionOptionTexts.SKIP_CHIP, ChipTone.ERR)
        if (teams) StateChip(SessionOptionTexts.TEAMS_CHIP, ChipTone.NEUTRAL)
    }
}

/** The rows "Permissions", "Agent teams" and "Works in" of the Session view. */
fun LazyListScope.sessionOptionItems(
    task: TaskView,
    projectMode: String?,
) {
    items(SessionOptionRows.rows(task, projectMode), key = { "options-${it.first}" }) { (label, value) ->
        Row(Modifier.fillMaxWidth().widthIn(max = MaxContentWidth).padding(horizontal = 16.dp, vertical = 2.dp)) {
            Text(label, style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(LABEL_SHARE))
            SelectionContainer(Modifier.weight(1f - LABEL_SHARE)) {
                Text(value, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

/** The share of the row width for the field label, as the other field rows. */
private const val LABEL_SHARE = 0.35f
