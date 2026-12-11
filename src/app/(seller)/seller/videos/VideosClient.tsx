"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Film,
  Plus,
  Trash2,
  Eye,
  Edit2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  Upload,
  Search,
  RefreshCw,
  HardDrive,
  Check,
  MoreVertical,
  Play,
  LayoutGrid,
  List,
  AlertTriangle,
  Layers,
  CloudUpload,
  Sparkles,
  Link as LinkIcon,
  Pause,
  RotateCcw,
  FileVideo,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductVideoPlayer } from "@/components/miniapp/ProductVideoPlayer";
import { TusVideoUploader } from "@/lib/bunny/client-upload";
import { PlanUpgradeModal } from "@/components/billing/PlanUpgradeModal";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { VideoPlanUpgradeModal } from "@/components/billing/VideoPlanUpgradeModal";
import { InlineVideoLibraryOnboarding } from "./InlineVideoLibraryOnboarding";
import { GenerateDeepLinkModal } from "@/components/seller/GenerateDeepLinkModal";
import { BatchUploadQueue, BatchUploadItem } from "@/lib/upload/batch-upload-manager";

export interface LibraryVideoItem {
  id: string;
  storeId: string;
  bunnyVideoId: string;
  title: string;
  description: string | null;
  durationSeconds: number | null;
  fileSizeBytes: number | null;
  thumbnailUrl: string | null;
  status: string; // 'UPLOADING' | 'PROCESSING' | 'READY' | 'FAILED'
  active: boolean;
  createdAt: string;
  updatedAt: string;
  assignmentCount?: number;
  assignedProductsCount?: number;
  assignments?: {
    id: string;
    productId: string;
    productTitle?: string;
  }[];
}

export interface VideoStorageUsage {
  usedBytes: number;
  quotaBytes: number;
  reservedBytes: number;
  usedGB: number;
  quotaGB: number;
  freeGB: number;
  percentage: number;
  hasVideoSubscription?: boolean;
  planName?: string | null;
  planPriceCents?: number | null;
  planUntil?: string | null;
  planExpired?: boolean;
  isUnlimited?: boolean;
}

interface VideosClientProps {
  initialVideos: LibraryVideoItem[];
  initialUsage: VideoStorageUsage;
  hideHeader?: boolean;
}

const GB = 1024 * 1024 * 1024;
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/**
 * Accepts either the UI shape (usedGB/quotaGB/freeGB/percentage) or the raw
 * service shape returned by /api/seller/videos (usedBytes/quotaGb/remainingBytes/percentUsed)
 * and always returns a fully-populated VideoStorageUsage.
 */
function normalizeUsage(raw: any): VideoStorageUsage {
  const r = raw || {};
  const usedBytes = num(r.usedBytes);
  const reservedBytes = num(r.reservedBytes);
  const quotaGB = num(r.quotaGB ?? r.quotaGb, 50) || 50;
  const quotaBytes = num(r.quotaBytes, quotaGB * GB) || quotaGB * GB;
  const usedGB = num(r.usedGB, usedBytes / GB);
  const freeGB =
    r.freeGB !== undefined
      ? num(r.freeGB)
      : r.remainingBytes !== undefined && r.remainingBytes !== null
        ? num(r.remainingBytes) / GB
        : Math.max(0, quotaGB - usedGB);
  const percentage = num(r.percentage ?? r.percentUsed);
  const isUnlimited = Boolean(r.isUnlimited);
  const hasVideoSubscription = Boolean(r.hasVideoSubscription ?? isUnlimited);
  const planName = r.planName || (isUnlimited ? "PROPRIETÁRIO / ILIMITADO" : null);
  const planPriceCents = r.planPriceCents || null;

  return {
    usedBytes,
    quotaBytes,
    reservedBytes,
    usedGB,
    quotaGB,
    freeGB,
    percentage,
    hasVideoSubscription,
    planName,
    planPriceCents,
    planUntil: r.planUntil || null,
    planExpired: Boolean(r.planExpired),
    isUnlimited,
  };
}

export default function VideosClient({ initialVideos, initialUsage, hideHeader }: VideosClientProps) {
  const [videosList, setVideosList] = useState<LibraryVideoItem[]>(initialVideos);
  const [usage, setUsage] = useState<VideoStorageUsage>(() => normalizeUsage(initialUsage));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  // Filters & Views
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Feedback Messages
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isVideoPlanModalOpen, setIsVideoPlanModalOpen] = useState(false);

  // Close active dropdown menu when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".video-card-menu")) {
        setActiveMenuId(null);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  const showFeedback = (msg: string, isError = false) => {
    if (isError) setErrorMsg(msg);
    else setSuccessMsg(msg);
    setTimeout(() => {
      setErrorMsg(null);
      setSuccessMsg(null);
    }, 4000);
  };

  // Refresh Data from API
  const refreshData = async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const res = await fetch("/api/seller/videos");
      const data = await res.json();
      if (data.success) {
        setVideosList(Array.isArray(data.videos) ? data.videos : []);
        if (data.usage) setUsage(normalizeUsage(data.usage));
      }
    } catch (err) {
      console.error("[VideosClient] Refresh Error:", err);
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  };

  // Poll processing videos
  const hasPendingVideos = videosList.some(
    (v) => v.status === "UPLOADING" || v.status === "PROCESSING"
  );

  useEffect(() => {
    if (!hasPendingVideos) return;
    const interval = setInterval(() => {
      refreshData(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [hasPendingVideos]);

  // Upload & Upgrade Modal State
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Batch Upload Queue State
  const [batchItems, setBatchItems] = useState<BatchUploadItem[]>([]);
  const [isQueuePaused, setIsQueuePaused] = useState(false);
  const [rejectedFilesMessages, setRejectedFilesMessages] = useState<string[]>([]);
  const queueRef = useRef<BatchUploadQueue | null>(null);

  // Initialize Batch Queue once
  useEffect(() => {
    if (!queueRef.current) {
      const freeBytes = usage.isUnlimited ? Number.MAX_SAFE_INTEGER : Math.max(0, usage.quotaBytes - usage.usedBytes - usage.reservedBytes);
      queueRef.current = new BatchUploadQueue({
        freeQuotaBytes: freeBytes,
        onQueueUpdate: (items) => {
          setBatchItems([...items]);
        },
        onItemUpdate: (item) => {
          if (queueRef.current) {
            setBatchItems(queueRef.current.getItems());
          }
          if (
            item.status === "CREATING_SESSION" ||
            item.status === "UPLOADING" ||
            item.status === "PROCESSING" ||
            item.status === "READY"
          ) {
            refreshData(true);
          }
        },
        onComplete: () => {
          const currentItems = queueRef.current ? queueRef.current.getItems() : [];
          const hasItems = currentItems.length > 0;
          const hasFailures = currentItems.some(
            (it) => it.status === "FAILED" || it.status === "CANCELED"
          );
          const allSuccessfulUploads =
            hasItems &&
            currentItems.every(
              (it) => it.status === "PROCESSING" || it.status === "READY"
            );

          refreshData(true);

          if (allSuccessfulUploads) {
            setIsUploadModalOpen(false);
            showFeedback("Todos os uploads foram concluídos com sucesso! O processamento continua na biblioteca.");
          } else if (hasFailures) {
            showFeedback(
              "Alguns uploads falharam. Verifique os itens no gerenciador de upload.",
              true
            );
          }
        },
      });
    }
  }, []);

  // Update freeQuota on quota changes without destroying existing queue items
  useEffect(() => {
    if (queueRef.current) {
      const freeBytes = usage.isUnlimited ? Number.MAX_SAFE_INTEGER : Math.max(0, usage.quotaBytes - usage.usedBytes - usage.reservedBytes);
      queueRef.current.updateFreeQuota(freeBytes);
    }
  }, [usage.quotaBytes, usage.usedBytes, usage.reservedBytes, usage.isUnlimited]);

  // Edit Modal State
  const [editingVideo, setEditingVideo] = useState<LibraryVideoItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete Modal State
  const [deletingVideo, setDeletingVideo] = useState<LibraryVideoItem | null>(null);
  const [deleteWarningInfo, setDeleteWarningInfo] = useState<{
    isAssigned?: boolean;
    isBlockedActiveAccesses?: boolean;
    activeAccessCount?: number;
    message?: string;
    assignedCount: number;
    products: { id: string; title: string }[];
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Bulk Delete State
  const [selectedVideoIds, setSelectedVideoIds] = useState<Set<string>>(new Set());
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [bulkDeleteSummary, setBulkDeleteSummary] = useState<{
    totalRequested: number;
    successCount: number;
    failureCount: number;
    results: Array<{
      id: string;
      success: boolean;
      code?: string;
      message?: string;
      title?: string;
      activeAccessCount?: number;
      assignedCount?: number;
      products?: Array<{ id: string; title: string }>;
    }>;
  } | null>(null);

  // Preview Player Modal State
  const [previewVideo, setPreviewVideo] = useState<LibraryVideoItem | null>(null);
  const [previewPlayback, setPreviewPlayback] = useState<{ playbackUrl: string; directUrl: string } | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  // Deep Link Modal State
  const [deepLinkModalVideo, setDeepLinkModalVideo] = useState<LibraryVideoItem | null>(null);

  const handleOpenDeepLinkModal = (video: LibraryVideoItem) => {
    if (video.status !== "READY") {
      showFeedback("Somente vídeos no status PRONTO (READY) podem gerar Deep Links.", true);
      return;
    }
    setDeepLinkModalVideo(video);
    setActiveMenuId(null);
  };

  // --- Handlers: Multi-File Batch Selection ---
  const handleMultipleFilesSelect = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const filesArray = Array.from(filesList);
    setRejectedFilesMessages([]);

    if (queueRef.current) {
      const res = queueRef.current.addFiles(filesArray);
      if (res.rejected.length > 0) {
        setRejectedFilesMessages(res.rejected);
      }
    }
  };

  const handleStartBatchQueue = () => {
    if (queueRef.current) {
      setIsQueuePaused(false);
      queueRef.current.start();
    }
  };

  const handlePauseBatchQueue = () => {
    if (queueRef.current) {
      setIsQueuePaused(true);
      queueRef.current.pause();
    }
  };

  const handleRemoveBatchItem = (id: string) => {
    if (queueRef.current) {
      queueRef.current.removeItem(id);
    }
  };

  const handleCancelBatchItem = (id: string) => {
    if (queueRef.current) {
      queueRef.current.cancelItem(id);
    }
  };

  const handleRetryBatchItem = (id: string) => {
    if (queueRef.current) {
      queueRef.current.retryItem(id);
    }
  };

  const handleItemTitleChange = (id: string, newTitle: string) => {
    if (queueRef.current) {
      const item = queueRef.current.getItem(id);
      if (item && (item.status === "QUEUED" || item.status === "FAILED")) {
        item.title = newTitle;
        setBatchItems(queueRef.current.getItems());
      }
    }
  };

  // --- Handlers: Edit ---
  const handleOpenEdit = (video: LibraryVideoItem) => {
    setEditingVideo(video);
    setEditTitle(video.title);
    setEditDescription(video.description || "");
    setActiveMenuId(null);
  };

  const handleSaveEdit = async () => {
    if (!editingVideo) return;
    if (!editTitle.trim()) {
      showFeedback("O título não pode ser vazio.", true);
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await fetch(`/api/seller/videos/${editingVideo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription.trim() || null,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Erro ao atualizar vídeo.");
      }

      showFeedback("Vídeo atualizado com sucesso!");
      setEditingVideo(null);
      refreshData();
    } catch (err: any) {
      showFeedback(err.message || "Erro ao salvar alterações.", true);
    } finally {
      setIsSavingEdit(false);
    }
  };

  // --- Handlers: Delete ---
  const handleOpenDelete = (video: LibraryVideoItem) => {
    setDeletingVideo(video);
    setActiveMenuId(null);
    const assignedCount = video.assignedProductsCount || video.assignmentCount || video.assignments?.length || 0;
    if (assignedCount > 0) {
      setDeleteWarningInfo({
        isAssigned: true,
        assignedCount,
        products: video.assignments?.map((a) => ({ id: a.productId, title: a.productTitle || "Produto" })) || [],
      });
    } else {
      setDeleteWarningInfo(null);
    }
  };

  const handleConfirmDelete = async (force = false) => {
    if (!deletingVideo) return;
    setIsDeleting(true);

    // Coordinate queue cancellation for uploading/processing videos
    if (queueRef.current) {
      const queueItems = queueRef.current.getItems();
      const matched = queueItems.find(
        (it) => it.videoId === deletingVideo.id || it.bunnyVideoId === deletingVideo.bunnyVideoId
      );
      if (matched && (matched.status === "UPLOADING" || matched.status === "CREATING_SESSION" || matched.status === "QUEUED")) {
        queueRef.current.cancelItem(matched.id);
      }
    }

    try {
      const res = await fetch(`/api/seller/videos/${deletingVideo.id}?force=${force ? "true" : "false"}`, {
        method: "DELETE",
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.code === "BLOCKED_ACTIVE_ACCESSES") {
          setDeleteWarningInfo({
            isBlockedActiveAccesses: true,
            activeAccessCount: data.activeAccessCount || 1,
            assignedCount: data.assignedCount || data.products?.length || 0,
            products: data.products || [],
            message: data.message,
          });
          setIsDeleting(false);
          return;
        }

        if (data.isAssigned || data.code === "LINKED_TO_PRODUCTS") {
          setDeleteWarningInfo({
            isAssigned: true,
            assignedCount: data.assignedCount,
            products: data.products || [],
          });
          setIsDeleting(false);
          return;
        }
        throw new Error(data.error || data.message || "Erro ao excluir vídeo.");
      }

      showFeedback("Vídeo excluído da biblioteca!");
      // If deleted video was selected, remove from selected set
      setSelectedVideoIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingVideo.id);
        return next;
      });
      setDeletingVideo(null);
      setDeleteWarningInfo(null);
      refreshData();
    } catch (err: any) {
      showFeedback(err.message || "Erro ao excluir vídeo.", true);
    } finally {
      setIsDeleting(false);
    }
  };

  // --- Handlers: Bulk Selection & Deletion ---
  const handleToggleSelect = (id: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    setSelectedVideoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (next.size >= 50) {
          showFeedback("Limite máximo de 50 vídeos por lote atingido.", true);
          return next;
        }
        next.add(id);
      }
      return next;
    });
  };

  // Filtered List
  const filteredVideos = videosList.filter((v) => {
    const matchesSearch = searchQuery
      ? v.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (v.description && v.description.toLowerCase().includes(searchQuery.toLowerCase()))
      : true;
    const matchesStatus =
      statusFilter === "ALL" ? true : v.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const readyCount = videosList.filter((v) => v.status === "READY").length;

  const isAllFilteredSelected =
    filteredVideos.length > 0 &&
    filteredVideos.every((v) => selectedVideoIds.has(v.id));

  const handleSelectAllFiltered = () => {
    if (isAllFilteredSelected) {
      setSelectedVideoIds((prev) => {
        const next = new Set(prev);
        filteredVideos.forEach((v) => next.delete(v.id));
        return next;
      });
    } else {
      setSelectedVideoIds((prev) => {
        const next = new Set(prev);
        for (const v of filteredVideos) {
          if (next.size >= 50) {
            showFeedback("Limite máximo de 50 vídeos por lote atingido.", true);
            break;
          }
          next.add(v.id);
        }
        return next;
      });
    }
  };

  const handleClearSelection = () => {
    setSelectedVideoIds(new Set());
  };

  const handleOpenBulkDelete = () => {
    if (selectedVideoIds.size === 0) return;
    setIsBulkDeleteModalOpen(true);
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedVideoIds.size === 0) return;
    setIsBulkDeleting(true);

    // Requirement 4: Cancel uploads in queue for any selected videos in UPLOADING/PROCESSING
    if (queueRef.current) {
      const queueItems = queueRef.current.getItems();
      for (const vid of selectedVideoIds) {
        const targetVideo = videosList.find((v) => v.id === vid);
        const matched = queueItems.find(
          (it) => it.videoId === vid || (targetVideo && it.bunnyVideoId === targetVideo.bunnyVideoId)
        );
        if (matched && (matched.status === "UPLOADING" || matched.status === "CREATING_SESSION" || matched.status === "QUEUED")) {
          queueRef.current.cancelItem(matched.id);
        }
      }
    }

    try {
      const videoIdsArray = Array.from(selectedVideoIds).slice(0, 50);
      const res = await fetch("/api/seller/videos/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoIds: videoIdsArray, force: true }),
      });

      const data = await res.json();
      if (!data.results && !data.success && data.error) {
        throw new Error(data.error);
      }

      const enrichedResults = (data.results || []).map((r: any) => {
        const targetVid = videosList.find((v) => v.id === r.id);
        return {
          ...r,
          title: targetVid?.title || r.id,
        };
      });

      setBulkDeleteSummary({
        totalRequested: data.totalRequested || videoIdsArray.length,
        successCount: data.successCount || 0,
        failureCount: data.failureCount || 0,
        results: enrichedResults,
      });

      // Remove successfully deleted IDs from selected set
      const nextSelected = new Set(selectedVideoIds);
      enrichedResults.forEach((r: any) => {
        if (r.success) {
          nextSelected.delete(r.id);
        }
      });
      setSelectedVideoIds(nextSelected);

      setIsBulkDeleteModalOpen(false);
      refreshData();

      if (data.successCount > 0) {
        showFeedback(`${data.successCount} vídeo(s) excluído(s) com sucesso.`);
      }
    } catch (err: any) {
      showFeedback(err.message || "Erro ao executar exclusão em massa.", true);
      setIsBulkDeleteModalOpen(false);
    } finally {
      setIsBulkDeleting(false);
    }
  };

  // --- Handlers: Preview ---
  const handleOpenPreview = async (video: LibraryVideoItem) => {
    setActiveMenuId(null);
    if (video.status !== "READY") {
      showFeedback("Este vídeo ainda está sendo processado.", true);
      return;
    }
    setPreviewVideo(video);
    setIsLoadingPreview(true);
    setPreviewPlayback(null);

    try {
      const res = await fetch(`/api/seller/videos/${video.id}/preview`);
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Falha ao carregar preview do vídeo.");
      }
      setPreviewPlayback(data.playback);
    } catch (err: any) {
      showFeedback(err.message || "Erro ao abrir preview do vídeo.", true);
      setPreviewVideo(null);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  // Format Helpers
  const formatDuration = (seconds: number | null) => {
    if (!seconds || seconds <= 0) return "--:--";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const formatFileSize = (bytes: number | null) => {
    if (!bytes || bytes <= 0) return "0 MB";
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(1)} GB`;
    }
    return `${mb.toFixed(1)} MB`;
  };



  return (
    <div className="space-y-6 fade-in w-full max-w-full min-w-0 pb-24">
      {/* Toast Feedbacks */}
      {errorMsg && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-3 bg-red-950/90 border border-red-500/30 text-red-200 px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
          <span className="text-xs font-medium">{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="ml-auto text-red-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-3 bg-emerald-950/90 border border-emerald-500/30 text-emerald-200 px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-medium">{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} className="ml-auto text-emerald-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Padronizado */}
      {!hideHeader ? (
        <SellerPageHeader
          title="Biblioteca de Vídeos"
          badge={
            usage.hasVideoSubscription ? (
              <span className="px-2 py-0.5 rounded-full text-xs font-sans font-medium tabular-nums bg-violet-500/10 text-violet-400 border border-violet-500/25">
                {videosList.length} {videosList.length === 1 ? "vídeo" : "vídeos"}
              </span>
            ) : null
          }
          subtitle="Gerencie seus vídeos e utilize-os na entrega automática de produtos digitais."
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refreshData()}
                disabled={isRefreshing}
                className="bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-zinc-300 hover:text-white text-xs rounded-xl h-9 px-3"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isRefreshing ? "animate-spin text-[#3984FF]" : ""}`} />
                Atualizar
              </Button>

              {usage.hasVideoSubscription && (
                <Button
                  onClick={() => setIsUploadModalOpen(true)}
                  className="bg-[#3984FF] hover:bg-[#2563EB] text-white font-medium text-xs rounded-xl px-3.5 h-9 shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Adicionar vídeo</span>
                </Button>
              )}
            </div>
          }
        />
      ) : (
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-white">Biblioteca de Vídeos</h3>
            {usage.hasVideoSubscription && (
              <span className="px-2 py-0.5 rounded-full text-xs font-sans font-medium tabular-nums bg-violet-500/10 text-violet-400 border border-violet-500/25">
                {videosList.length} {videosList.length === 1 ? "vídeo" : "vídeos"}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refreshData()}
              disabled={isRefreshing}
              className="bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-zinc-300 hover:text-white text-xs rounded-xl h-9 px-3"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isRefreshing ? "animate-spin text-[#3984FF]" : ""}`} />
              Atualizar
            </Button>
            {usage.hasVideoSubscription && (
              <Button
                onClick={() => setIsUploadModalOpen(true)}
                className="bg-[#3984FF] hover:bg-[#2563EB] text-white font-medium text-xs rounded-xl px-3.5 h-9 shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Adicionar vídeo</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {/* PAYWALL / LOCK SCREEN FOR UN-SUBSCRIBED SELLERS */}
      {!usage.hasVideoSubscription && !usage.isUnlimited ? (
        <InlineVideoLibraryOnboarding
          expired={usage.planExpired}
          onSubscriptionSuccess={() => refreshData()}
        />
      ) : (
        <>
          {/* ACTIVE SUBSCRIPTION STORAGE BAR */}
          {(() => {
            const isUnlimited = Boolean(usage.isUnlimited);
            const isOverQuota = !isUnlimited && usage.usedGB > usage.quotaGB;
            const isFull = !isUnlimited && (usage.percentage >= 100 || isOverQuota);
            const isNearFull = !isUnlimited && usage.percentage >= 90 && usage.percentage < 100;
            const isWarning = !isUnlimited && usage.percentage >= 80 && usage.percentage < 90;

            return (
              <div className="bg-[#0F0F12] border border-white/5 rounded-2xl p-5 shadow-lg relative overflow-hidden space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-zinc-300 font-bold text-xs uppercase tracking-wider">
                    <HardDrive className="w-4 h-4 text-violet-400" />
                    <span>PLANO: {usage.planName || (isUnlimited ? "ADMIN / ILIMITADO" : "ATIVO")}</span>
                    {usage.planPriceCents && (
                      <span className="text-[10px] text-zinc-400 font-normal">
                        (R$ {(usage.planPriceCents / 100).toFixed(2).replace(".", ",")} / mês{usage.planUntil ? ` · vale até ${new Date(usage.planUntil).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-zinc-300 font-bold">
                      {usage.usedGB.toFixed(1)} GB / {isUnlimited ? "ILIMITADO" : `${usage.quotaGB} GB`}
                    </span>
                    {!isUnlimited && (
                      <Button
                        size="sm"
                        onClick={() => setIsVideoPlanModalOpen(true)}
                        className="bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl px-3 py-1 shadow-md shadow-violet-600/20"
                      >
                        <Sparkles className="w-3.5 h-3.5 mr-1" />
                        FAZER UPGRADE
                      </Button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-[#16161C] border border-white/10 rounded-full h-3 overflow-hidden p-0.5 shadow-inner">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isFull ? "bg-red-600 animate-pulse" : isNearFull ? "bg-orange-500" : isWarning ? "bg-amber-500" : "bg-violet-500"
                    }`}
                    style={{ width: `${isUnlimited ? 100 : Math.min(Math.max(usage.percentage, 1), 100)}%` }}
                  />
                </div>

                <div className="flex justify-between items-center text-xs text-zinc-400 font-mono">
                  <span>{isUnlimited ? "Uso sem restrições" : `${usage.percentage.toFixed(1)}% utilizado`}</span>
                  <span>{isUnlimited ? "Ilimitado" : `${usage.freeGB.toFixed(1)} GB disponíveis`}</span>
                </div>

                {/* Warnings Banners */}
                {isOverQuota && (
                  <div className="mt-2 p-3 rounded-xl bg-red-950/80 border border-red-500/30 text-red-200 text-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                      <span>Seu plano atual possui {usage.quotaGB} GB, mas você utiliza {usage.usedGB.toFixed(1)} GB. Exclua arquivos ou faça upgrade para continuar enviando vídeos.</span>
                    </div>
                    <Button size="sm" onClick={() => setIsVideoPlanModalOpen(true)} className="bg-violet-600 hover:bg-violet-500 text-white text-xs rounded-lg shrink-0">
                      Aumentar Armazenamento
                    </Button>
                  </div>
                )}

                {!isOverQuota && isFull && (
                  <div className="mt-2 p-3 rounded-xl bg-red-950/80 border border-red-500/30 text-red-200 text-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                      <span>Seu armazenamento está cheio. Faça upgrade para continuar enviando vídeos.</span>
                    </div>
                    <Button size="sm" onClick={() => setIsVideoPlanModalOpen(true)} className="bg-violet-600 hover:bg-violet-500 text-white text-xs rounded-lg shrink-0">
                      Aumentar Armazenamento
                    </Button>
                  </div>
                )}

                {!isFull && isNearFull && (
                  <div className="mt-2 p-3 rounded-xl bg-orange-950/80 border border-orange-500/30 text-orange-200 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0" />
                    <span>Seu armazenamento está quase cheio (90%).</span>
                  </div>
                )}

                {!isFull && !isNearFull && isWarning && (
                  <div className="mt-2 p-3 rounded-xl bg-amber-950/80 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Você já utilizou 80% do armazenamento.</span>
                  </div>
                )}
              </div>
            );
          })()}

      {/* 7. KPIs (Matching Dashboard KPI Grid) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 w-full max-w-full">
        <div className="bg-[#171717] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between min-h-[110px]">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-zinc-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">VÍDEOS</span>
            <Film className="w-4 h-4 text-[#3984FF]" />
          </div>
          <div>
            <h3 className="text-lg sm:text-2xl font-black text-white tracking-tight truncate font-mono">{videosList.length}</h3>
            <p className="text-[11px] text-zinc-500 mt-0.5 truncate">{videosList.length === 0 ? "Nenhum vídeo enviado" : `${videosList.length} vídeos no catálogo`}</p>
          </div>
        </div>

        <div className="bg-[#171717] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between min-h-[110px]">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-zinc-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">ARMAZENAMENTO</span>
            <HardDrive className="w-4 h-4 text-[#3984FF]" />
          </div>
          <div>
            <h3 className="text-lg sm:text-2xl font-black text-white tracking-tight truncate font-mono">{usage.usedGB.toFixed(1)} GB</h3>
            <p className="text-[11px] text-zinc-500 mt-0.5 truncate">{usage.freeGB.toFixed(1)} GB disponíveis</p>
          </div>
        </div>

        <div className="bg-[#171717] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between min-h-[110px]">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-zinc-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">DISPONÍVEIS</span>
            <CloudUpload className="w-4 h-4 text-[#3984FF]" />
          </div>
          <div>
            <h3 className="text-lg sm:text-2xl font-black text-white tracking-tight truncate font-mono">{usage.freeGB.toFixed(1)} GB</h3>
            <p className="text-[11px] text-zinc-500 mt-0.5 truncate">Quota restante do plano</p>
          </div>
        </div>

        <div className="bg-[#171717] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between min-h-[110px]">
          <div className="flex items-center justify-between text-zinc-400 mb-1">
            <span className="text-zinc-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider truncate">PRONTOS</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h3 className="text-lg sm:text-2xl font-black text-white tracking-tight truncate font-mono">{readyCount}</h3>
            <p className="text-[11px] text-zinc-500 mt-0.5 truncate">{readyCount === 0 ? "Nenhum processado" : `${readyCount} prontos para uso`}</p>
          </div>
        </div>
      </div>

      {/* 8. TOOLBAR (Matching Products Filter & Search Bar) */}
      <div className="flex flex-col md:flex-row items-center gap-3 bg-[#171717] p-3 border border-white/[0.08] rounded-2xl shadow-xl">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Buscar em ${videosList.length} vídeos...`}
            className="w-full bg-[#111215] border border-white/10 rounded-xl py-2 pl-10 pr-4 text-xs text-white focus:outline-none focus:border-[#3984FF] transition-all placeholder:text-zinc-500 [&::-webkit-search-cancel-button]:hidden"
          />
        </div>

        <div className="w-full md:w-auto shrink-0 flex items-center justify-between md:justify-end gap-2">
          <span className="text-xs text-zinc-500 font-mono hidden sm:inline mr-1">
            {filteredVideos.length} {filteredVideos.length === 1 ? "vídeo" : "vídeos"}
          </span>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#111215] border border-white/10 rounded-xl px-3 py-2 text-xs text-zinc-300 focus:outline-none focus:border-[#3984FF] transition-all w-full md:w-40 appearance-none"
          >
            <option value="ALL">Todos os status</option>
            <option value="READY">Prontos</option>
            <option value="PROCESSING">Processando</option>
            <option value="UPLOADING">Enviando</option>
            <option value="FAILED">Erro</option>
          </select>

          {/* Select All Checkbox */}
          {filteredVideos.length > 0 && (
            <div
              onClick={handleSelectAllFiltered}
              className="flex items-center gap-2 px-3 py-2 bg-[#111215] hover:bg-white/5 rounded-xl border border-white/10 cursor-pointer transition select-none shrink-0"
              title="Selecionar todos os vídeos exibidos"
            >
              <div
                className={`w-4 h-4 rounded border flex items-center justify-center transition ${
                  isAllFilteredSelected
                    ? "bg-[#3984FF] border-[#3984FF] text-white"
                    : selectedVideoIds.size > 0
                    ? "bg-[#3984FF]/20 border-[#3984FF]/50 text-[#3984FF]"
                    : "bg-zinc-800 border-zinc-600 text-transparent"
                }`}
              >
                <Check className={`w-3 h-3 stroke-[3] ${selectedVideoIds.size > 0 ? "opacity-100" : "opacity-0"}`} />
              </div>
              <span className="text-xs text-zinc-300 font-medium hidden lg:inline">
                Selecionar todos
              </span>
            </div>
          )}

          <div className="flex bg-[#111215] p-1 rounded-xl border border-white/10 shrink-0">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${viewMode === "grid" ? "bg-[#3984FF] text-white shadow-xs" : "text-zinc-500 hover:text-white"}`}
              title="Visualização em Grade"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${viewMode === "list" ? "bg-[#3984FF] text-white shadow-xs" : "text-zinc-500 hover:text-white"}`}
              title="Visualização em Lista"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Floating Bulk Action Bar */}
      {selectedVideoIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#171717]/95 border border-red-500/40 backdrop-blur-xl px-5 py-3 rounded-2xl shadow-2xl shadow-black/90 flex items-center gap-4 text-xs animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div className="flex items-center gap-2.5 text-white font-semibold">
            <span className="w-6 h-6 rounded-lg bg-red-600/20 border border-red-500/40 text-red-400 font-mono font-bold flex items-center justify-center text-xs">
              {selectedVideoIds.size}
            </span>
            <span>{selectedVideoIds.size === 1 ? "vídeo selecionado" : "vídeos selecionados"}</span>
          </div>

          <div className="h-4 w-px bg-white/15" />

          <button
            onClick={handleClearSelection}
            className="text-zinc-400 hover:text-white transition px-2 py-1 rounded-lg hover:bg-white/5 font-medium cursor-pointer"
          >
            Desmarcar todos
          </button>

          <Button
            size="sm"
            onClick={handleOpenBulkDelete}
            className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl px-4 py-2 shadow-lg shadow-red-600/30 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Excluir selecionados
          </Button>
        </div>
      )}

      {/* 9 & 10. GRID & LIST VIEWS / COMPACT EMPTY STATE */}
      {filteredVideos.length === 0 ? (
        /* 10. COMPACT EMPTY STATE */
        <div className="py-12 text-center flex flex-col items-center justify-center bg-[#171717] rounded-2xl border border-white/[0.08] shadow-xl p-6">
          <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center mb-3 border border-white/10">
            <Film className="w-7 h-7 text-zinc-500" />
          </div>
          <h3 className="text-white font-bold text-sm mb-1">Nenhum vídeo encontrado</h3>
          <p className="text-zinc-500 text-xs max-w-sm mb-5">
            {videosList.length === 0
              ? "Envie seu primeiro vídeo para começar a utilizar na sua biblioteca."
              : "Nenhum vídeo corresponde aos termos da busca."}
          </p>
          <Button
            onClick={() => setIsUploadModalOpen(true)}
            className="bg-[#3984FF] hover:bg-[#2563EB] text-white font-bold text-xs rounded-xl px-4 py-2 shadow-lg shadow-[#3984FF]/20 cursor-pointer"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Adicionar vídeo
          </Button>
        </div>
      ) : viewMode === "grid" ? (
        /* 9. GRID DE VÍDEOS (Standardized WebGran Product Grid Layout Responsivo) */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4">
          {filteredVideos.map((video) => {
            const assignedCount = video.assignedProductsCount || video.assignmentCount || video.assignments?.length || 0;
            return (
              <div
                key={video.id}
                className={`border rounded-2xl flex flex-col shadow-lg transition-all duration-200 group relative ${
                  selectedVideoIds.has(video.id)
                    ? "bg-red-950/15 border-red-500/50 shadow-red-950/30"
                    : "bg-[#0F0F12] border-white/5 hover:border-white/10"
                } ${activeMenuId === video.id ? "z-40" : "z-10"}`}
              >
                {/* Compact Fixed Height Image Banner (h-36 = 144px) */}
                <div
                  className="w-full h-36 bg-zinc-900 relative rounded-t-2xl overflow-hidden shrink-0 border-b border-white/5 cursor-pointer"
                  onClick={() => video.status === "READY" && handleOpenPreview(video)}
                >
                  {/* Select Checkbox (Top-Right) */}
                  <div
                    onClick={(e) => handleToggleSelect(video.id, e)}
                    className={`absolute top-2.5 right-2.5 z-20 w-6 h-6 rounded-lg backdrop-blur-md border flex items-center justify-center cursor-pointer transition shadow-md ${
                      selectedVideoIds.has(video.id)
                        ? "bg-red-600 border-red-500 text-white"
                        : "bg-black/60 hover:bg-black/80 border-white/20 text-transparent"
                    }`}
                    title={selectedVideoIds.has(video.id) ? "Desmarcar vídeo" : "Selecionar vídeo"}
                  >
                    <Check className={`w-3.5 h-3.5 stroke-[3] ${selectedVideoIds.has(video.id) ? "opacity-100" : "opacity-0"}`} />
                  </div>
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 gap-1">
                      <Film className="w-7 h-7" />
                      <span className="text-[10px]">Sem thumbnail</span>
                    </div>
                  )}

                  {/* Play Overlay */}
                  {video.status === "READY" && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <div className="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </div>
                  )}

                  {/* Status Badges */}
                  <div className="absolute top-2.5 left-2.5 z-10">
                    {video.status === "READY" && (
                      <span className="bg-emerald-500/20 text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-md border border-emerald-500/30 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> PRONTO
                      </span>
                    )}
                    {video.status === "PROCESSING" && (
                      <span className="bg-amber-500/20 text-amber-400 text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-md border border-amber-500/30 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> PROCESSANDO
                      </span>
                    )}
                    {video.status === "UPLOADING" && (
                      <span className="bg-blue-500/20 text-blue-400 text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-md border border-blue-500/30 flex items-center gap-1">
                        <Upload className="w-3 h-3" /> ENVIANDO
                      </span>
                    )}
                    {video.status === "FAILED" && (
                      <span className="bg-red-500/20 text-red-400 text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-md border border-red-500/30">
                        ! ERRO
                      </span>
                    )}
                  </div>

                  {/* Duration Badge */}
                  {video.durationSeconds && video.durationSeconds > 0 && (
                    <div className="absolute bottom-2.5 right-2.5 bg-black/80 backdrop-blur-md text-zinc-300 text-[10px] font-mono px-2 py-0.5 rounded border border-white/10">
                      {formatDuration(video.durationSeconds)}
                    </div>
                  )}
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3 rounded-b-2xl">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3
                        className="text-white font-bold text-sm truncate group-hover:text-red-400 transition-colors"
                        title={video.title}
                      >
                        {video.title}
                      </h3>

                      {/* Dropdown Menu (⋮) */}
                      <div className="relative video-card-menu">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(activeMenuId === video.id ? null : video.id);
                          }}
                          className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-[#16161C] transition"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {activeMenuId === video.id && (
                          <div className="absolute right-0 bottom-full mb-1 z-50 w-48 bg-[#121216] border border-white/10 rounded-xl shadow-2xl py-1 text-xs text-zinc-200 animate-in fade-in zoom-in-95 duration-100">
                            {video.status === "READY" && (
                              <>
                                <button
                                  onClick={() => handleOpenDeepLinkModal(video)}
                                  className="w-full text-left px-3 py-2 hover:bg-[#1A1A22] text-violet-400 font-semibold flex items-center gap-2 transition-colors"
                                >
                                  <LinkIcon className="w-3.5 h-3.5 text-violet-400" /> Gerar Deep Link
                                </button>
                                <button
                                  onClick={() => handleOpenPreview(video)}
                                  className="w-full text-left px-3 py-2 hover:bg-[#1A1A22] flex items-center gap-2 transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5 text-red-400" /> Visualizar
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => handleOpenEdit(video)}
                              className="w-full text-left px-3 py-2 hover:bg-[#1A1A22] flex items-center gap-2 transition-colors"
                            >
                              <Edit2 className="w-3.5 h-3.5 text-zinc-400" /> Editar
                            </button>
                            <button
                              onClick={() => handleOpenDelete(video)}
                              className="w-full text-left px-3 py-2 hover:bg-red-950/40 text-red-400 flex items-center gap-2 transition-colors border-t border-white/5 mt-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Excluir
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {video.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2">
                        {video.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs text-zinc-400 font-mono">
                    <span>{formatFileSize(video.fileSizeBytes)}</span>
                    <span className="flex items-center gap-1 text-zinc-400 font-sans text-xs">
                      <Layers className="w-3 h-3 text-red-400" />
                      {assignedCount > 0 ? `Usado em ${assignedCount} produto${assignedCount > 1 ? "s" : ""}` : "Não associado"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW RESPONSIVA */
        <div className="bg-[#0F0F12] border border-white/5 rounded-2xl overflow-hidden shadow-lg">
          <div className="divide-y divide-white/5">
            {filteredVideos.map((video) => {
              const assignedCount = video.assignedProductsCount || video.assignmentCount || video.assignments?.length || 0;
              return (
                <div
                  key={video.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition group ${
                    selectedVideoIds.has(video.id)
                      ? "bg-red-950/20 hover:bg-red-950/30 border-l-2 border-red-500"
                      : "hover:bg-[#16161C]/50"
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    {/* Select Checkbox in List View */}
                    <div
                      onClick={(e) => handleToggleSelect(video.id, e)}
                      className="shrink-0 flex items-center justify-center cursor-pointer p-1"
                      title={selectedVideoIds.has(video.id) ? "Desmarcar vídeo" : "Selecionar vídeo"}
                    >
                      <div
                        className={`w-5 h-5 rounded-lg border flex items-center justify-center transition ${
                          selectedVideoIds.has(video.id)
                            ? "bg-red-600 border-red-500 text-white"
                            : "bg-[#16161C] hover:bg-zinc-800 border-white/20 text-transparent"
                        }`}
                      >
                        <Check className={`w-3.5 h-3.5 stroke-[3] ${selectedVideoIds.has(video.id) ? "opacity-100" : "opacity-0"}`} />
                      </div>
                    </div>

                    <div
                      className="w-24 aspect-video bg-zinc-900 rounded-xl overflow-hidden relative shrink-0 border border-white/5 cursor-pointer"
                      onClick={() => video.status === "READY" && handleOpenPreview(video)}
                    >
                      {video.thumbnailUrl ? (
                        <img src={video.thumbnailUrl} alt={video.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-600">
                          <Film className="w-6 h-6" />
                        </div>
                      )}
                      {video.durationSeconds && video.durationSeconds > 0 && (
                        <span className="absolute bottom-1 right-1 bg-black/80 text-[9px] font-mono text-zinc-300 px-1 rounded">
                          {formatDuration(video.durationSeconds)}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <h4
                        className="font-bold text-white text-sm truncate group-hover:text-red-400 transition-colors"
                        title={video.title}
                      >
                        {video.title}
                      </h4>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400 font-mono">
                        <span>{formatFileSize(video.fileSizeBytes)}</span>
                        <span>•</span>
                        <span className="text-zinc-400 font-sans">
                          {assignedCount > 0 ? `Usado em ${assignedCount} produto(s)` : "Não associado"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-white/5">
                    <div className="text-xs">
                      {video.status === "READY" && (
                        <span className="text-emerald-400 font-bold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> PRONTO
                        </span>
                      )}
                      {video.status === "PROCESSING" && (
                        <span className="text-amber-400 font-bold flex items-center gap-1">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> PROCESSANDO
                        </span>
                      )}
                      {video.status === "UPLOADING" && (
                        <span className="text-blue-400 font-bold flex items-center gap-1">
                          <Upload className="w-3.5 h-3.5" /> ENVIANDO
                        </span>
                      )}
                      {video.status === "FAILED" && <span className="text-red-400 font-bold">! ERRO</span>}
                    </div>

                    <div className="flex items-center gap-2">
                      {video.status === "READY" && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenDeepLinkModal(video)}
                            className="bg-violet-600/10 border-violet-500/30 text-xs text-violet-300 hover:bg-violet-600/20 rounded-xl"
                            title="Gerar Deep Link"
                          >
                            <LinkIcon className="w-3.5 h-3.5 mr-1 text-violet-400" /> Deep Link
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenPreview(video)}
                            className="bg-[#16161C] border-white/10 text-xs text-zinc-300 hover:bg-zinc-800 rounded-xl"
                          >
                            <Eye className="w-3.5 h-3.5 mr-1 text-red-400" /> Visualizar
                          </Button>
                        </>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenEdit(video)}
                        className="bg-[#16161C] border-white/10 text-xs text-zinc-300 hover:bg-zinc-800 rounded-xl p-2"
                        title="Editar"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenDelete(video)}
                        className="bg-[#16161C] border-white/10 text-xs text-red-400 hover:bg-red-950/40 rounded-xl p-2"
                        title="Excluir"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  )}

  {/* BATCH UPLOAD QUEUE MODAL */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/10 rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl relative max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-white/5 pb-3.5 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-violet-600/10 border border-violet-500/20 text-violet-400 flex items-center justify-center">
                  <CloudUpload className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    Gerenciador de Upload em Lote
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Selecione múltiplos vídeos para envio sequencial automático.
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsUploadModalOpen(false);
                  setRejectedFilesMessages([]);
                }}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Rejection / Warning Alerts */}
            {rejectedFilesMessages.length > 0 && (
              <div className="bg-amber-950/80 border border-amber-500/30 text-amber-200 text-xs p-3.5 rounded-xl space-y-1 shrink-0">
                <div className="flex items-center gap-2 font-bold text-amber-400 mb-1">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Alguns arquivos não puderam ser adicionados à fila:</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-zinc-300">
                  {rejectedFilesMessages.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-4 overflow-y-auto pr-1 flex-1">
              {/* Multi-file Dropzone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleMultipleFilesSelect(e.dataTransfer.files);
                }}
                className="border-2 border-dashed border-white/10 hover:border-violet-500/50 bg-[#16161C] hover:bg-[#1A1A22] rounded-2xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center space-y-2 group"
              >
                <CloudUpload className="w-8 h-8 text-zinc-500 group-hover:text-violet-400 transition-colors" />
                <div className="text-xs font-bold text-white">
                  Clique ou arraste múltiplos arquivos de vídeo aqui
                </div>
                <span className="text-[11px] text-zinc-500">
                  Formatos suportados: MP4, MOV, MKV, AVI (sem limite por arquivo)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  multiple
                  onChange={(e) => handleMultipleFilesSelect(e.target.files)}
                  className="hidden"
                />
              </div>

              {/* Queue Summary Bar */}
              {batchItems.length > 0 && (() => {
                const totalBytes = batchItems.reduce((acc, it) => acc + it.fileSizeBytes, 0);
                const uploadedBytes = batchItems.reduce((acc, it) => acc + (it.bytesUploaded || 0), 0);
                const overallPercent = totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 0;
                const activeItem = batchItems.find((it) => it.status === "UPLOADING" || it.status === "CREATING_SESSION");
                const isCompletedAll = batchItems.length > 0 && batchItems.every((it) => it.status === "PROCESSING" || it.status === "READY");

                return (
                  <div className="bg-[#16161C] border border-white/5 rounded-2xl p-4 space-y-3 shadow-inner">
                    <div className="flex justify-between items-center text-xs font-mono">
                      <div className="flex items-center gap-2">
                        <span className="text-white font-bold">
                          Fila: {batchItems.filter((i) => i.status === "PROCESSING" || i.status === "READY").length} / {batchItems.length} concluídos
                        </span>
                        <span className="text-zinc-500">|</span>
                        <span className="text-zinc-400">
                          {formatFileSize(uploadedBytes)} / {formatFileSize(totalBytes)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-bold text-violet-400">
                        {overallPercent}%
                      </div>
                    </div>

                    {/* Overall Progress Bar */}
                    <div className="w-full bg-[#0F0F12] rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-violet-600 h-full transition-all duration-300"
                        style={{ width: `${overallPercent}%` }}
                      />
                    </div>

                    {/* Active Upload Velocity and ETA */}
                    {activeItem && activeItem.status === "UPLOADING" && activeItem.speedFormatted && (
                      <div className="flex justify-between items-center text-[11px] font-mono text-zinc-400 pt-1 border-t border-white/5">
                        <span className="flex items-center gap-1.5">
                          <Loader2 className="w-3 h-3 animate-spin text-violet-400" />
                          Enviando: <strong className="text-white">{activeItem.title}</strong>
                        </span>
                        <span className="text-zinc-300">
                          {activeItem.speedFormatted}
                          {activeItem.etaSeconds ? ` (Restante: ${activeItem.etaSeconds}s)` : ""}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Items List */}
              {batchItems.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                    Itens na Fila ({batchItems.length})
                  </div>
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {batchItems.map((item) => (
                      <div
                        key={item.id}
                        className="bg-[#16161C] border border-white/5 rounded-xl p-3 flex flex-col gap-2 transition-all"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <FileVideo className="w-4 h-4 text-violet-400 shrink-0" />
                            {item.status === "QUEUED" || item.status === "FAILED" ? (
                              <input
                                type="text"
                                value={item.title}
                                onChange={(e) => handleItemTitleChange(item.id, e.target.value)}
                                className="bg-[#0F0F12] border border-white/10 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-violet-500/50 w-full"
                              />
                            ) : (
                              <span className="text-xs font-bold text-white truncate" title={item.title}>
                                {item.title}
                              </span>
                            )}
                            <span className="text-[11px] text-zinc-500 font-mono shrink-0">
                              ({formatFileSize(item.fileSizeBytes)})
                            </span>
                          </div>

                          {/* Status Badge */}
                          <div className="flex items-center gap-2 shrink-0">
                            {item.status === "QUEUED" && (
                              <span className="text-[10px] font-bold bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded-md">
                                AGUARDANDO
                              </span>
                            )}
                            {item.status === "CREATING_SESSION" && (
                              <span className="text-[10px] font-bold bg-violet-950/80 text-violet-300 border border-violet-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" /> SESSÃO...
                              </span>
                            )}
                            {item.status === "UPLOADING" && (
                              <span className="text-[10px] font-bold bg-violet-900/60 text-violet-200 border border-violet-500/40 px-2 py-0.5 rounded-md flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" /> ENVIANDO ({item.progressPercent}%)
                              </span>
                            )}
                            {item.status === "PROCESSING" && (
                              <span className="text-[10px] font-bold bg-amber-950/80 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" /> PROCESSANDO
                              </span>
                            )}
                            {item.status === "READY" && (
                              <span className="text-[10px] font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                                <Check className="w-3 h-3" /> PRONTO
                              </span>
                            )}
                            {item.status === "FAILED" && (
                              <span className="text-[10px] font-bold bg-red-950/80 text-red-400 border border-red-500/30 px-2 py-0.5 rounded-md">
                                FALHOU
                              </span>
                            )}
                            {item.status === "CANCELED" && (
                              <span className="text-[10px] font-bold bg-zinc-900 text-zinc-500 border border-white/5 px-2 py-0.5 rounded-md">
                                CANCELADO
                              </span>
                            )}

                            {/* Item Actions */}
                            {item.status === "QUEUED" && (
                              <button
                                onClick={() => handleRemoveBatchItem(item.id)}
                                className="text-zinc-500 hover:text-red-400 p-1"
                                title="Remover da fila"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {(item.status === "UPLOADING" || item.status === "CREATING_SESSION") && (
                              <button
                                onClick={() => handleCancelBatchItem(item.id)}
                                className="text-zinc-400 hover:text-red-400 p-1"
                                title="Cancelar envio"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {(item.status === "FAILED" || item.status === "CANCELED") && (
                              <button
                                onClick={() => handleRetryBatchItem(item.id)}
                                className="text-violet-400 hover:text-violet-300 p-1"
                                title="Tentar novamente"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Error Message if Failed */}
                        {item.error && (
                          <div className="text-[11px] text-red-400 font-mono bg-red-950/40 border border-red-500/20 rounded-lg p-2 flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />
                            <span>{item.error}</span>
                          </div>
                        )}

                        {/* Item Progress Bar */}
                        {item.status === "UPLOADING" && (
                          <div className="w-full bg-[#0F0F12] rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-violet-500 h-full transition-all duration-300"
                              style={{ width: `${item.progressPercent}%` }}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer Controls */}
            <div className="flex justify-between items-center border-t border-white/5 pt-4 shrink-0">
              <span className="text-[11px] text-zinc-400 font-mono">
                Disponível: <strong className="text-white">{usage.isUnlimited ? "ILIMITADO" : `${usage.freeGB.toFixed(1)} GB`}</strong>
              </span>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={() => setIsUploadModalOpen(false)}
                  className="bg-[#16161C] border-white/10 text-zinc-300 text-xs rounded-xl"
                >
                  Fechar
                </Button>

                {batchItems.some((it) => it.status === "UPLOADING" || it.status === "CREATING_SESSION") ? (
                  <Button
                    onClick={handlePauseBatchQueue}
                    className="bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-xl px-4 py-2"
                  >
                    <Pause className="w-4 h-4 mr-1.5" />
                    Pausar Fila
                  </Button>
                ) : (
                  <Button
                    onClick={handleStartBatchQueue}
                    disabled={!batchItems.some((it) => it.status === "QUEUED" || it.status === "FAILED")}
                    className="bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl px-4 py-2 shadow-lg shadow-violet-600/20"
                  >
                    <Play className="w-4 h-4 mr-1.5 fill-current" />
                    Iniciar Fila
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/10 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-red-500" />
                Editar Vídeo
              </h3>
              <button onClick={() => setEditingVideo(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Título</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full bg-[#16161C] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">Descrição</label>
                <textarea
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full bg-[#16161C] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500/50"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-white/5 pt-3">
              <Button
                variant="outline"
                onClick={() => setEditingVideo(null)}
                className="bg-[#16161C] border-white/10 text-zinc-300 text-xs rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleSaveEdit}
                disabled={isSavingEdit || !editTitle.trim()}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl"
              >
                {isSavingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : "Salvar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingVideo && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/10 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-500" />
                Excluir da Biblioteca
              </h3>
              <button
                onClick={() => {
                  setDeletingVideo(null);
                  setDeleteWarningInfo(null);
                }}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {deleteWarningInfo?.isBlockedActiveAccesses ? (
              <div className="space-y-3">
                <div className="bg-red-950/80 border border-red-500/30 text-red-200 text-xs p-3.5 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 font-bold text-red-400">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Exclusão Bloqueada — Acessos Ativos de Compradores</span>
                  </div>
                  <p className="text-zinc-300 text-xs">
                    {deleteWarningInfo.message ||
                      `Este vídeo está vinculado a produto(s) com ${deleteWarningInfo.activeAccessCount} acesso(s) ativo(s) de compradores. A exclusão é bloqueada para proteger o acesso comercial dos clientes.`}
                  </p>
                  {deleteWarningInfo.products?.length > 0 && (
                    <ul className="list-disc list-inside font-semibold text-red-300 pt-1 space-y-0.5">
                      {deleteWarningInfo.products.map((p) => (
                        <li key={p.id}>{p.title}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : deleteWarningInfo?.isAssigned ? (
              <div className="space-y-3">
                <div className="bg-amber-950/80 border border-amber-500/30 text-amber-200 text-xs p-3.5 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 font-bold text-amber-400">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Este vídeo está vinculado a {deleteWarningInfo.assignedCount} produto(s).</span>
                  </div>
                  <p className="text-zinc-300 text-xs">
                    A exclusão removerá o vídeo dos produtos abaixo:
                  </p>
                  <ul className="list-disc list-inside font-semibold text-amber-300 pt-1 space-y-0.5">
                    {deleteWarningInfo.products.map((p) => (
                      <li key={p.id}>{p.title}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-300">
                Tem certeza que deseja excluir o vídeo <strong className="text-white">"{deletingVideo.title}"</strong> da sua biblioteca?
                Esta ação é irreversível.
              </p>
            )}

            <div className="flex justify-end gap-2 border-t border-white/5 pt-3">
              {deleteWarningInfo?.isBlockedActiveAccesses ? (
                <Button
                  onClick={() => {
                    setDeletingVideo(null);
                    setDeleteWarningInfo(null);
                  }}
                  className="bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs rounded-xl"
                >
                  Entendido
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDeletingVideo(null);
                      setDeleteWarningInfo(null);
                    }}
                    className="bg-[#16161C] border-white/10 text-zinc-300 text-xs rounded-xl"
                  >
                    Cancelar
                  </Button>
                  <Button
                    onClick={() => handleConfirmDelete(deleteWarningInfo?.isAssigned ? true : false)}
                    disabled={isDeleting}
                    className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl"
                  >
                    {isDeleting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Excluir Vídeo"
                    )}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* BULK DELETE CONFIRMATION MODAL */}
      {isBulkDeleteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/10 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/5 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-500" />
                Exclusão em Massa de Vídeos
              </h3>
              <button
                onClick={() => setIsBulkDeleteModalOpen(false)}
                disabled={isBulkDeleting}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const selectedList = videosList.filter((v) => selectedVideoIds.has(v.id));
              const assignedCount = selectedList.filter(
                (v) => (v.assignedProductsCount || v.assignmentCount || v.assignments?.length || 0) > 0
              ).length;
              const processingCount = selectedList.filter(
                (v) => v.status === "PROCESSING" || v.status === "UPLOADING"
              ).length;

              return (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-300">
                    Você selecionou <strong className="text-white font-mono">{selectedVideoIds.size} vídeo(s)</strong> para exclusão definitiva.
                    Esta ação é irreversível e os arquivos serão removidos da CDN e do sistema.
                  </p>

                  {assignedCount > 0 && (
                    <div className="bg-amber-950/70 border border-amber-500/30 text-amber-200 text-xs p-3 rounded-xl flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">{assignedCount} vídeo(s) vinculado(s) a produtos.</span>
                        <p className="text-[11px] text-zinc-300 mt-0.5">
                          Eles serão desvinculados dos produtos caso estes não possuam compradores com acesso ativo.
                        </p>
                      </div>
                    </div>
                  )}

                  {processingCount > 0 && (
                    <div className="bg-blue-950/70 border border-blue-500/30 text-blue-200 text-xs p-3 rounded-xl flex items-start gap-2.5">
                      <Upload className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">{processingCount} vídeo(s) em envio ou processamento.</span>
                        <p className="text-[11px] text-zinc-300 mt-0.5">
                          O upload será cancelado na fila e a reserva de espaço será liberada.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="bg-violet-950/40 border border-violet-500/20 text-zinc-300 text-[11px] p-3 rounded-xl">
                    <span className="font-bold text-violet-300">Proteção Comercial:</span> Vídeos associados a produtos com compradores com acesso ativo serão preservados automaticamente pelo servidor.
                  </div>
                </div>
              );
            })()}

            <div className="flex justify-end gap-2 border-t border-white/5 pt-3">
              <Button
                variant="outline"
                onClick={() => setIsBulkDeleteModalOpen(false)}
                disabled={isBulkDeleting}
                className="bg-[#16161C] border-white/10 text-zinc-300 text-xs rounded-xl"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleConfirmBulkDelete}
                disabled={isBulkDeleting}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl px-4 py-2 flex items-center gap-1.5"
              >
                {isBulkDeleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    Excluir {selectedVideoIds.size} Vídeos
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* BULK DELETE SUMMARY / RESULTS MODAL */}
      {bulkDeleteSummary && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/10 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-white/5 pb-3 shrink-0">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Resultado da Exclusão em Massa
              </h3>
              <button
                onClick={() => setBulkDeleteSummary(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto pr-1 flex-1 text-xs">
              {/* Stat Counters */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-emerald-950/30 border border-emerald-500/20 rounded-xl p-3 text-center">
                  <span className="text-xl font-bold font-mono text-emerald-400">
                    {bulkDeleteSummary.successCount}
                  </span>
                  <p className="text-[11px] text-zinc-400 mt-0.5">Excluídos com sucesso</p>
                </div>
                <div className="bg-red-950/30 border border-red-500/20 rounded-xl p-3 text-center">
                  <span className="text-xl font-bold font-mono text-red-400">
                    {bulkDeleteSummary.failureCount}
                  </span>
                  <p className="text-[11px] text-zinc-400 mt-0.5">Falhas / Bloqueios</p>
                </div>
              </div>

              {/* Failures List */}
              {bulkDeleteSummary.failureCount > 0 && (
                <div className="space-y-2">
                  <h4 className="text-zinc-300 font-bold text-xs flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-red-400" />
                    Itens que não puderam ser excluídos:
                  </h4>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {bulkDeleteSummary.results
                      .filter((r) => !r.success)
                      .map((item, idx) => (
                        <div
                          key={idx}
                          className="bg-[#16161C] border border-white/5 rounded-xl p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white truncate">
                              {item.title || item.id}
                            </span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/30 shrink-0">
                              {item.code || "ERRO"}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            {item.code === "BLOCKED_ACTIVE_ACCESSES"
                              ? "Bloqueado por proteção comercial: o produto associado possui clientes com acesso ativo."
                              : item.code === "BUNNY_DELETE_FAILED"
                              ? "Falha temporária de comunicação com a CDN Bunny Stream. Tente novamente mais tarde."
                              : item.message || "Erro desconhecido ao processar item."}
                          </p>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {bulkDeleteSummary.failureCount === 0 && (
                <div className="bg-emerald-950/40 border border-emerald-500/30 text-emerald-200 p-3.5 rounded-xl text-center">
                  Todos os vídeos selecionados foram excluídos com sucesso e a quota foi atualizada.
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-white/5 pt-3 shrink-0">
              <Button
                onClick={() => setBulkDeleteSummary(null)}
                className="bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl px-4 py-2"
              >
                Concluir
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW MODAL */}
      {previewVideo && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#121215] border border-white/10 rounded-2xl max-w-4xl w-full p-5 space-y-3 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Film className="w-4 h-4 text-red-500" />
                {previewVideo.title}
              </h3>
              <button onClick={() => setPreviewVideo(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="aspect-video bg-black rounded-xl overflow-hidden relative flex items-center justify-center border border-white/10">
              {isLoadingPreview ? (
                <div className="flex flex-col items-center text-zinc-400 space-y-2">
                  <Loader2 className="w-7 h-7 animate-spin text-red-500" />
                  <span className="text-xs font-mono">Carregando player...</span>
                </div>
              ) : previewPlayback ? (
                <ProductVideoPlayer
                  videoId={previewVideo.id}
                  playbackUrl={previewPlayback.playbackUrl}
                  directUrl={previewPlayback.directUrl}
                  posterUrl={previewVideo.thumbnailUrl || undefined}
                  title={previewVideo.title}
                />
              ) : (
                <span className="text-xs text-red-400">Não foi possível carregar o vídeo.</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PLAN UPGRADE MODAL */}
      <PlanUpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        onSuccess={() => refreshData()}
      />

      {/* VIDEO LIBRARY PLAN UPGRADE MODAL */}
      <VideoPlanUpgradeModal
        isOpen={isVideoPlanModalOpen}
        onClose={() => setIsVideoPlanModalOpen(false)}
        onSuccess={() => refreshData()}
        currentPlanName={usage.planName}
      />

      {/* GENERATE DEEP LINK MODAL */}
      <GenerateDeepLinkModal
        isOpen={Boolean(deepLinkModalVideo)}
        onClose={() => setDeepLinkModalVideo(null)}
        video={deepLinkModalVideo}
      />
    </div>
  );
}
