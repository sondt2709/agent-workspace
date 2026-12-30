// The parts of the Inbox screens for the topic and the invalid cards (openspec inbox-topic-agent).
package com.agentworkspace.android.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.agentworkspace.control.InboxCard
import com.agentworkspace.control.InboxTopics
import com.agentworkspace.control.StoppedTopicSession
import com.agentworkspace.control.WorkspaceSnapshot

/** A topic session that stopped: "Session stopped: <topic>: <cause>" and "Resume session". */
@Composable
internal fun StoppedTopicRow(
    session: StoppedTopicSession,
    onResume: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(session.text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        OutlinedButton(onClick = onResume) { Text("Resume session", maxLines = 1, softWrap = false) }
    }
}

/** The topic chip and its menu: many topics, each with its unread open cards (openspec inbox-topic-agent). */
@Composable
internal fun TopicChips(
    snapshot: WorkspaceSnapshot,
    selected: List<String>,
    onChange: (List<String>) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    val rows = InboxTopics.rows(snapshot)
    if (rows.isEmpty()) return
    Box {
        FilterChip(selected.isNotEmpty(), { open = true }, label = { Text(InboxTopics.label(selected, rows)) })
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            for (row in rows) {
                val on = row.id in selected
                DropdownMenuItem(
                    text = { Text((if (on) "✓ " else "   ") + row.name) },
                    trailingIcon = if (row.unread > 0) ({ Text("${row.unread}", color = muted()) }) else null,
                    onClick = { onChange(if (on) selected - row.id else selected + row.id) },
                )
            }
            if (selected.isNotEmpty()) {
                DropdownMenuItem(text = { Text("Clear") }, onClick = { onChange(emptyList()) })
            }
        }
    }
}

/** Why the agent marked the card invalid, "Mark valid" and the card that replaces it. */
@Composable
internal fun InvalidPart(
    card: InboxCard,
    onValid: () -> Unit,
    onOpenCard: (String) -> Unit,
) {
    val invalid = card.invalid ?: return
    Text("Invalid: ${invalid.reason}", color = MaterialTheme.colorScheme.error)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        OutlinedButton(onClick = onValid) { Text("Mark valid") }
        invalid.replacedBy?.let { id ->
            OutlinedButton(onClick = { onOpenCard(id) }) { Text("Open the new card") }
        }
    }
}

/** The name of the topic of a card, its id when the topic is deleted, or null with no topic. */
internal fun topicLabel(
    snapshot: WorkspaceSnapshot,
    card: InboxCard,
): String? = card.topic?.let { InboxTopics.names(snapshot.sources)[it] ?: it }
