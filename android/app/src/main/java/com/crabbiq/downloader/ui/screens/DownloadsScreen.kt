package com.crabbiq.downloader.ui.screens

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.crabbiq.downloader.data.DownloadRecord
import com.crabbiq.downloader.engine.DownloadForegroundService
import com.crabbiq.downloader.engine.FileOpener
import com.crabbiq.downloader.ui.components.formatBytes

@Composable
fun DownloadsScreen(
    downloads: List<DownloadRecord>,
    onDelete: (String) -> Unit
) {
    val context = LocalContext.current
    var filter by remember { mutableStateOf("All") }
    var isGrid by remember { mutableStateOf(false) }
    var sortBy by remember { mutableStateOf("Newest") }
    var sortMenuExpanded by remember { mutableStateOf(false) }
    var pendingDelete by remember { mutableStateOf<DownloadRecord?>(null) }

    val filters = listOf("All", "Active", "Completed", "Failed")
    val sortOptions = listOf("Newest", "Oldest", "Name", "Size")

    val filtered = downloads
        .filter { d ->
            when (filter) {
                "Active" -> d.status == "downloading" || d.status == "queued" || d.status == "paused"
                "Completed" -> d.status == "completed"
                "Failed" -> d.status == "failed" || d.status == "cancelled"
                else -> true
            }
        }
        .let { list ->
            when (sortBy) {
                "Oldest" -> list.sortedBy { it.createdAt }
                "Name" -> list.sortedBy { it.fileName.lowercase() }
                "Size" -> list.sortedByDescending { it.totalBytes ?: it.downloadedBytes }
                else -> list.sortedByDescending { it.createdAt }
            }
        }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Downloads", style = MaterialTheme.typography.headlineMedium)

            Row(verticalAlignment = Alignment.CenterVertically) {
                Box {
                    IconButton(onClick = { sortMenuExpanded = true }) {
                        Icon(Icons.Default.Sort, contentDescription = "Sort")
                    }
                    DropdownMenu(expanded = sortMenuExpanded, onDismissRequest = { sortMenuExpanded = false }) {
                        sortOptions.forEach { opt ->
                            DropdownMenuItem(
                                text = { Text(opt) },
                                onClick = {
                                    sortBy = opt
                                    sortMenuExpanded = false
                                }
                            )
                        }
                    }
                }
                IconButton(onClick = { isGrid = !isGrid }) {
                    Icon(
                        if (isGrid) Icons.Default.ViewList else Icons.Default.GridView,
                        contentDescription = "Toggle View"
                    )
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            filters.forEach { f ->
                FilterChip(
                    selected = filter == f,
                    onClick = { filter = f },
                    label = { Text(f) }
                )
            }
        }

        if (filtered.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text("No downloads here.", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        } else if (isGrid) {
            LazyVerticalGrid(
                columns = GridCells.Fixed(2),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                items(filtered, key = { it.id }) { item ->
                    DownloadItemCard(
                        item = item,
                        isGrid = true,
                        onPause = {
                            context.startService(Intent(context, DownloadForegroundService::class.java).apply {
                                action = DownloadForegroundService.ACTION_PAUSE
                                putExtra(DownloadForegroundService.EXTRA_ID, item.id)
                            })
                        },
                        onResume = {
                            context.startService(Intent(context, DownloadForegroundService::class.java).apply {
                                action = DownloadForegroundService.ACTION_RESUME
                                putExtra(DownloadForegroundService.EXTRA_ID, item.id)
                            })
                        },
                        onCancel = {
                            context.startService(Intent(context, DownloadForegroundService::class.java).apply {
                                action = DownloadForegroundService.ACTION_CANCEL
                                putExtra(DownloadForegroundService.EXTRA_ID, item.id)
                            })
                        },
                        onRequestDelete = { pendingDelete = item }
                    )
                }
            }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(filtered, key = { it.id }) { item ->
                    DownloadItemCard(
                        item = item,
                        isGrid = false,
                        onPause = {
                            context.startService(Intent(context, DownloadForegroundService::class.java).apply {
                                action = DownloadForegroundService.ACTION_PAUSE
                                putExtra(DownloadForegroundService.EXTRA_ID, item.id)
                            })
                        },
                        onResume = {
                            context.startService(Intent(context, DownloadForegroundService::class.java).apply {
                                action = DownloadForegroundService.ACTION_RESUME
                                putExtra(DownloadForegroundService.EXTRA_ID, item.id)
                            })
                        },
                        onCancel = {
                            context.startService(Intent(context, DownloadForegroundService::class.java).apply {
                                action = DownloadForegroundService.ACTION_CANCEL
                                putExtra(DownloadForegroundService.EXTRA_ID, item.id)
                            })
                        },
                        onRequestDelete = { pendingDelete = item }
                    )
                }
            }
        }
    }

    pendingDelete?.let { target ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            containerColor = MaterialTheme.colorScheme.surface,
            titleContentColor = MaterialTheme.colorScheme.onSurface,
            textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            shape = RoundedCornerShape(22.dp),
            title = { Text("Delete Download?", style = MaterialTheme.typography.titleLarge) },
            text = { Text("Remove \"${target.fileName}\" from downloads?", style = MaterialTheme.typography.bodyMedium) },
            confirmButton = {
                Button(
                    onClick = {
                        onDelete(target.id)
                        pendingDelete = null
                    },
                    shape = RoundedCornerShape(12.dp)
                ) { Text("Delete") }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun DownloadItemCard(
    item: DownloadRecord,
    isGrid: Boolean,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onCancel: () -> Unit,
    onRequestDelete: () -> Unit
) {
    val context = LocalContext.current
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = item.status == "completed") {
                FileOpener.openFile(context, item.filePath)
            },
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (isGrid) {
                if (!item.thumbnail.isNullOrBlank()) {
                    AsyncImage(
                        model = item.thumbnail,
                        contentDescription = item.fileName,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(92.dp)
                            .clip(RoundedCornerShape(10.dp)),
                        contentScale = ContentScale.Crop
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(92.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(item.format, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
                    }
                }
                Text(item.fileName, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text("${item.format} • ${item.status}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (!item.thumbnail.isNullOrBlank()) {
                        AsyncImage(
                            model = item.thumbnail,
                            contentDescription = item.fileName,
                            modifier = Modifier
                                .size(68.dp, 48.dp)
                                .clip(RoundedCornerShape(10.dp)),
                            contentScale = ContentScale.Crop
                        )
                    } else {
                        Box(
                            modifier = Modifier
                                .size(68.dp, 48.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(item.format, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                        }
                    }

                    Column(modifier = Modifier.weight(1f)) {
                        Text(item.fileName, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            "${item.format} • ${formatBytes(item.downloadedBytes)} / ${formatBytes(item.totalBytes)} • ${item.status}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            if (item.status == "downloading" || item.status == "paused") {
                val progress = if (item.totalBytes != null && item.totalBytes > 0) {
                    (item.downloadedBytes.toFloat() / item.totalBytes.toFloat()).coerceIn(0f, 1f)
                } else null
                if (progress != null) {
                    LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp)))
                } else {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp)))
                }
            }

            if (!item.error.isNullOrBlank()) {
                Text(item.error, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }

            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                if (item.status == "downloading") {
                    IconButton(onClick = onPause, modifier = Modifier.size(34.dp)) { Icon(Icons.Default.Pause, contentDescription = "Pause") }
                } else if (item.status == "paused" || item.status == "failed") {
                    IconButton(onClick = onResume, modifier = Modifier.size(34.dp)) { Icon(Icons.Default.PlayArrow, contentDescription = "Resume") }
                }
                if (item.status == "downloading" || item.status == "queued") {
                    IconButton(onClick = onCancel, modifier = Modifier.size(34.dp)) { Icon(Icons.Default.Close, contentDescription = "Cancel") }
                }
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onRequestDelete, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Default.Delete, contentDescription = "Delete")
                }
            }
        }
    }
}
