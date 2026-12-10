package com.crabbiq.downloader

import android.Manifest
import android.content.BroadcastReceiver
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.crabbiq.downloader.data.CrabbiqDatabase
import com.crabbiq.downloader.data.DownloadRecord
import com.crabbiq.downloader.engine.ClipboardMonitorService
import com.crabbiq.downloader.engine.DownloadForegroundService
import com.crabbiq.downloader.engine.MediaExtractor
import com.crabbiq.downloader.engine.MediaInfo
import com.crabbiq.downloader.security.UrlSecurity
import com.crabbiq.downloader.ui.components.DownloadModalSheet
import com.crabbiq.downloader.ui.screens.DownloadsScreen
import com.crabbiq.downloader.ui.screens.HistoryScreen
import com.crabbiq.downloader.ui.screens.HomeScreen
import com.crabbiq.downloader.ui.screens.SettingsScreen
import com.crabbiq.downloader.ui.theme.CrabbiqTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {

    private lateinit var db: CrabbiqDatabase
    private var lastResumedClipUrl: String? = null
    private val clipboardPromptUrlState = mutableStateOf<String?>(null)

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {}

    private var downloadsListState = mutableStateOf<List<DownloadRecord>>(emptyList())

    private val updateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            downloadsListState.value = db.getAllDownloads()
        }
    }

    @OptIn(ExperimentalFoundationApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        db = CrabbiqDatabase(this)
        downloadsListState.value = db.getAllDownloads()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        syncClipboardMonitorService(db.getSettings().clipboardMonitorEnabled)

        setContent {
            var settings by remember { mutableStateOf(db.getSettings()) }
            val pagerState = rememberPagerState(initialPage = 0, pageCount = { 4 })
            var urlInput by remember { mutableStateOf("") }
            var isLoading by remember { mutableStateOf(false) }
            var errorText by remember { mutableStateOf<String?>(null) }
            var mediaInfo by remember { mutableStateOf<MediaInfo?>(null) }
            var showModal by remember { mutableStateOf(false) }
            var showSplash by remember { mutableStateOf(true) }
            var showOverlayPrompt by remember {
                mutableStateOf(
                    settings.clipboardMonitorEnabled && !Settings.canDrawOverlays(this@MainActivity)
                )
            }

            val downloads by downloadsListState
            val scope = rememberCoroutineScope()

            LaunchedEffect(Unit) {
                delay(700)
                showSplash = false
            }

            fun performFetch(targetUrl: String, autoOpenModal: Boolean) {
                val clean = targetUrl.trim()
                if (clean.isEmpty()) return
                urlInput = clean
                isLoading = true
                errorText = null
                scope.launch {
                    try {
                        val info = withContext(Dispatchers.IO) { MediaExtractor.extract(clean) }
                        mediaInfo = info
                        if (autoOpenModal) showModal = true
                    } catch (e: Exception) {
                        mediaInfo = null
                        errorText = e.message ?: "Failed to extract media from URL."
                    } finally {
                        isLoading = false
                    }
                }
            }

            val detectedClip = clipboardPromptUrlState.value
            LaunchedEffect(detectedClip) {
                if (!detectedClip.isNullOrBlank()) {
                    clipboardPromptUrlState.value = null
                    pagerState.animateScrollToPage(0)
                    performFetch(detectedClip, autoOpenModal = true)
                }
            }

            CrabbiqTheme(themeMode = settings.theme, accentHex = settings.accentColor) {
                Box(modifier = Modifier.fillMaxSize()) {
                    Scaffold(
                        bottomBar = {
                            SlidingIndicatorNavBar(
                                currentPage = pagerState.currentPage,
                                pageOffset = pagerState.currentPageOffsetFraction,
                                onSelect = { page ->
                                    scope.launch { pagerState.animateScrollToPage(page) }
                                }
                            )
                        }
                    ) { innerPadding ->
                        HorizontalPager(
                            state = pagerState,
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(innerPadding)
                        ) { page ->
                            when (page) {
                                0 -> HomeScreen(
                                    urlInput = urlInput,
                                    onUrlChange = { urlInput = it },
                                    isLoading = isLoading,
                                    errorText = errorText,
                                    mediaInfo = mediaInfo,
                                    recentDownloads = downloads,
                                    onFetch = { performFetch(it, autoOpenModal = true) },
                                    onOpenOptions = { if (mediaInfo != null) showModal = true },
                                    onOpenSettings = { scope.launch { pagerState.animateScrollToPage(3) } },
                                    onSeeAllDownloads = { scope.launch { pagerState.animateScrollToPage(1) } }
                                )
                                1 -> DownloadsScreen(
                                    downloads = downloads,
                                    onDelete = { id ->
                                        db.deleteDownload(id)
                                        downloadsListState.value = db.getAllDownloads()
                                    }
                                )
                                2 -> HistoryScreen(
                                    downloads = downloads,
                                    onDelete = { id ->
                                        db.deleteDownload(id)
                                        downloadsListState.value = db.getAllDownloads()
                                    },
                                    onClearAll = {
                                        db.clearHistory()
                                        downloadsListState.value = db.getAllDownloads()
                                    }
                                )
                                3 -> SettingsScreen(
                                    settings = settings,
                                    onUpdate = { updated ->
                                        db.updateSettings(updated)
                                        settings = updated
                                        syncClipboardMonitorService(updated.clipboardMonitorEnabled)
                                    }
                                )
                            }
                        }

                        if (showModal && mediaInfo != null) {
                            DownloadModalSheet(
                                mediaInfo = mediaInfo!!,
                                onDismiss = { showModal = false },
                                onStartDownload = { option ->
                                    showModal = false
                                    DownloadForegroundService.enqueue(this@MainActivity, mediaInfo!!, option)
                                    scope.launch { pagerState.animateScrollToPage(1) }
                                }
                            )
                        }

                        if (showOverlayPrompt) {
                            AlertDialog(
                                onDismissRequest = { showOverlayPrompt = false },
                                containerColor = MaterialTheme.colorScheme.surface,
                                titleContentColor = MaterialTheme.colorScheme.onSurface,
                                textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                shape = RoundedCornerShape(22.dp),
                                title = { Text("Enable Real-Time Clipboard?", style = MaterialTheme.typography.titleLarge) },
                                text = {
                                    Text(
                                        "Android requires \"Display over other apps\" permission for CRABBIQ to detect copied links in the background.",
                                        style = MaterialTheme.typography.bodyMedium
                                    )
                                },
                                confirmButton = {
                                    Button(
                                        onClick = {
                                            showOverlayPrompt = false
                                            startActivity(
                                                Intent(
                                                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                                    Uri.parse("package:$packageName")
                                                )
                                            )
                                        },
                                        shape = RoundedCornerShape(12.dp)
                                    ) { Text("Grant Permission") }
                                },
                                dismissButton = {
                                    TextButton(onClick = { showOverlayPrompt = false }) { Text("Later") }
                                }
                            )
                        }
                    }

                    // Minimal Splash / Loading Screen
                    AnimatedVisibility(
                        visible = showSplash,
                        exit = fadeOut()
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(MaterialTheme.colorScheme.background),
                            contentAlignment = Alignment.Center
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Image(
                                    painter = painterResource(id = R.drawable.crabbiq_logo),
                                    contentDescription = "CRABBIQ",
                                    modifier = Modifier.size(64.dp)
                                )
                                Text("CRABBIQ", style = MaterialTheme.typography.headlineMedium)
                                Text(
                                    "Narotech India",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && db.getSettings().clipboardMonitorEnabled) {
            try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                val text = cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString()
                val url = UrlSecurity.extractFirstUrl(text)
                if (!url.isNullOrBlank() && url != lastResumedClipUrl) {
                    lastResumedClipUrl = url
                    clipboardPromptUrlState.value = url
                }
            } catch (_: Exception) {}
        }
    }

    private fun syncClipboardMonitorService(enabled: Boolean) {
        val intent = Intent(this, ClipboardMonitorService::class.java)
        val settings = db.getSettings()
        val shouldRun = enabled && settings.backgroundNotifications
        try {
            if (shouldRun) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(intent)
                } else {
                    startService(intent)
                }
            } else {
                stopService(intent)
                val nm = getSystemService(android.app.NotificationManager::class.java)
                nm.cancel(ClipboardMonitorService.MONITOR_NOTIF_ID)
                nm.cancel(ClipboardMonitorService.DETECTED_NOTIF_ID)
            }
        } catch (_: Exception) {}
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(DownloadForegroundService.ACTION_BROADCAST_UPDATE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(updateReceiver, filter, RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(updateReceiver, filter)
        }
        downloadsListState.value = db.getAllDownloads()
    }

    override fun onStop() {
        super.onStop()
        try {
            unregisterReceiver(updateReceiver)
        } catch (_: Exception) {}
    }
}

private data class NavTabItem(
    val label: String,
    val filledIcon: ImageVector,
    val outlinedIcon: ImageVector
)

@Composable
private fun SlidingIndicatorNavBar(
    currentPage: Int,
    pageOffset: Float,
    onSelect: (Int) -> Unit
) {
    val items = listOf(
        NavTabItem("Home", Icons.Filled.Home, Icons.Outlined.Home),
        NavTabItem("Downloads", Icons.Filled.Download, Icons.Outlined.Download),
        NavTabItem("History", Icons.Filled.History, Icons.Outlined.History),
        NavTabItem("Settings", Icons.Filled.Settings, Icons.Outlined.Settings)
    )

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(14.dp, RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)),
        shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
        color = MaterialTheme.colorScheme.background
    ) {
        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            val tabWidth = maxWidth / items.size
            val indicatorWidth = 48.dp
            val fractionPos = (currentPage + pageOffset).coerceIn(0f, (items.size - 1).toFloat())
            val indicatorOffsetX = tabWidth * fractionPos + (tabWidth - indicatorWidth) / 2f

            Column(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 10.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    items.forEachIndexed { idx, item ->
                        val active = currentPage == idx
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    onClick = { onSelect(idx) }
                                ),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(3.dp)
                        ) {
                            Icon(
                                imageVector = if (active) item.filledIcon else item.outlinedIcon,
                                contentDescription = item.label,
                                tint = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(24.dp)
                            )
                            Text(
                                text = item.label,
                                fontSize = 11.sp,
                                fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }

                // Smoothly sliding bottom pill indicator
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .offset(x = indicatorOffsetX)
                            .width(indicatorWidth)
                            .height(4.dp)
                            .clip(RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp))
                            .background(MaterialTheme.colorScheme.primary)
                    )
                }
            }
        }
    }
}
