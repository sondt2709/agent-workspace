package com.agentworkspace.android.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.agentworkspace.android.R
import com.agentworkspace.control.CardTexts
import com.agentworkspace.control.InboxCard
import com.agentworkspace.control.WorkspaceSnapshot

/** The number of selected cards, "Select all", "Mark read" and "Clear selection" (openspec inbox-mark-read). */
@Composable
internal fun RowScope.SelectionActions(
    selection: List<InboxCard>,
    onAll: () -> Unit,
    onRead: () -> Unit,
    onClear: () -> Unit,
) {
    Text(
        "${selection.size} selected",
        style = AwType.title,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.weight(1f),
    )
    OutlinedButton(onClick = onAll) { Text("Select all", maxLines = 1, softWrap = false) }
    Button(onClick = onRead, enabled = selection.any { !it.read }) { Text("Mark read", maxLines = 1, softWrap = false) }
    IconButton(onClick = onClear, modifier = Modifier.size(ControlHeight)) {
        AwIcon(R.drawable.ic_close, "Clear selection")
    }
}

/** A row of the Inbox: a tap opens the card, a long press starts the selection. */
@Composable
internal fun CardRow(
    card: InboxCard,
    snapshot: WorkspaceSnapshot,
    open: Boolean,
    /** Null while no card is selected: then a tap opens the card, and a long press starts the selection. */
    selected: Boolean?,
    onOpen: () -> Unit,
    onSelect: () -> Unit,
) {
    val project = card.project?.let { slug -> snapshot.projects.firstOrNull { it.slug == slug }?.label ?: slug }
    val topic = topicLabel(snapshot, card)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .background(
                if (selected ?: open) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface,
            ).combinedClickable(
                onClickLabel = if (selected == null) "Open" else "Select",
                onLongClickLabel = "Select",
                onClick = if (selected == null) onOpen else onSelect,
                onLongClick = onSelect,
            ).semantics { if (selected != null) this.selected = selected }
            .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(8.dp)
                .background(
                    if (card.read) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.primary,
                    CircleShape,
                ),
        )
        if (selected == true) SelectedBox() else CategoryBox(card.category)
        Column(Modifier.weight(1f)) {
            Text(
                CardTexts.plain(card.title),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                fontWeight = if (card.read) FontWeight.Normal else FontWeight.Bold,
                textDecoration = if (card.invalid == null) null else TextDecoration.LineThrough,
            )
            // The time is on the second line: the title keeps the width, and a long source gets shorter.
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    listOfNotNull(
                        topic,
                        project,
                        card.conversationName,
                        card.urgency.takeIf { it == "high" }?.let { "high urgency" },
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    cardTime(card.lastMessageAt),
                    style = MaterialTheme.typography.bodySmall,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

/** The check of a selected card, in the place and the size of [CategoryBox]. */
@Composable
private fun SelectedBox() =
    Box(
        Modifier.size(24.dp).background(MaterialTheme.colorScheme.primary, RoundedCornerShape(6.dp)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            painterResource(R.drawable.ic_check),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onPrimary,
            modifier = Modifier.size(16.dp),
        )
    }
