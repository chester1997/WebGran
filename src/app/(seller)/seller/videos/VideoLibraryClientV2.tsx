"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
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
  RefreshCw,
  HardDrive,
  Check,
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
  Clock,
  Power,
  ExternalLink,
} from "lucide-react";
import {
  StatCard,
  Toolbar,
  SearchInput,
  Button,
  IconButton,
  Card,
  Chip,
  RowMenu,
  EmptyState,
  ConfirmDialog,
  Toast,
} from "@/components/seller-v2";
import { getVideoAssignedCount } from "./video-assignment";
import { ProductVideoPlayer } from "@/components/miniapp/ProductVideoPlayer";
import { VideoPlanUpgradeModal } from "@/components/billing/VideoPlanUpgradeModal";
import { InlineVideoLibraryOnboarding } from "./InlineVideoLibraryOnboarding";
import SellerPageHeader from "@/components/layout/SellerPageHeader";
import { HeaderMeta } from "@/components/layout/HeaderMeta";
import { GenerateDeepLinkModal } from "@/components/seller/GenerateDeepLinkModal";
import { BatchUploadQueue, BatchUploadItem } from "@/lib/upload/batch-upload-manager";
import { FolderInput } from "lucide-react";
import { BodyPortal } from "@/components/ui/BodyPortal";
import type { LibraryFolders } from "@/lib/videos/folder-service";
import { folderAndDescendants, type FolderNode } from "@/lib/videos/seasons";
import { ConfirmDeleteFolderModal, FolderBrowser, FolderNameModal, MoveToFolderModal, countInFolder } from "./LibraryFolders";
import { createFolderAction, deleteFolderAction, ensureFolderPathsAction, listFoldersAction, moveFoldersAction, moveVideosAction, renameFolderAction } from "./folder-actions";
import { FolderUp } from "lucide-react";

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
  isUnlimited?: boolean;
}

export interface VideoLibraryClientV2Props {
  initialVideos: LibraryVideoItem[];
  initialUsage: VideoStorageUsage;
  hideHeader?: boolean;
  /** "Gerar Deep Link" é ferramenta de admin (o servidor também confere) */
  canDeepLink?: boolean;
  /** Pastas na biblioteca (por enquanto só a conta proprietária) */
  foldersEnabled?: boolean;
  initialFolders?: LibraryFolders | null;
}

const GB = 1024 * 1024 * 1024;
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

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
    isUnlimited,
  };
}

export default function VideoLibraryClientV2({
  initialVideos,
  initialUsage,
  hideHeader = false,
  canDeepLink = false,
  foldersEnabled = false,
  initialFolders = null,
}: VideoLibraryClientV2Props) {
  const [videosList, setVideosList] = useState<LibraryVideoItem[]>(initialVideos);

  // ---------------- Pastas ----------------
  const [folderData, setFolderData] = useState<LibraryFolders>(initialFolders || { ready: false, folders: [], items: {} });
  const [currentFolder, setCurrentFolder] = useState<string | null>(null);
  const [folderNameModal, setFolderNameModal] = useState<{ mode: "create" | "rename"; folder?: FolderNode } | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<FolderNode | null>(null);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [pickedFolders, setPickedFolders] = useState<Set<string>>(new Set());
  const [moveFolderIds, setMoveFolderIds] = useState<string[] | null>(null);
  const [folderBusy, setFolderBusy] = useState(false);
  const canMove = foldersEnabled && folderData.ready;
  const [usage, setUsage] = useState<VideoStorageUsage>(() => normalizeUsage(initialUsage));
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filtros & Visualização
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [activeFilter, setActiveFilter] = useState<string>("ALL");
  const [linkFilter, setLinkFilter] = useState<"ALL" | "UNLINKED" | "LINKED">("ALL");
  // Ordem dos vídeos: numérica pelo nome (S01E01, S01E02… / Parte 2 antes de Parte 10) ou mais recentes
  const [sortOrder, setSortOrderState] = useState<"NAME" | "RECENT">("NAME");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("wg-video-sort");
      if (saved === "RECENT" || saved === "NAME") setSortOrderState(saved);
    } catch {}
  }, []);
  const setSortOrder = (v: "NAME" | "RECENT") => {
    setSortOrderState(v);
    try {
      window.localStorage.setItem("wg-video-sort", v);
    } catch {}
  };
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Feedback Toasts
  const [toast, setToast] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  // Modais de Upgrade & Deep Link
  const [isVideoPlanModalOpen, setIsVideoPlanModalOpen] = useState(false);
  const [deepLinkModalVideo, setDeepLinkModalVideo] = useState<LibraryVideoItem | null>(null);

  // Upload em Lote (Batch)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchUploadItem[]>([]);
  const [isQueuePaused, setIsQueuePaused] = useState(false);
  const [rejectedFilesMessages, setRejectedFilesMessages] = useState<string[]>([]);
  const queueRef = useRef<BatchUploadQueue | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  /** Envio de pasta: item da fila → pasta da biblioteca onde o vídeo deve ficar */
  const pendingFolderRef = useRef<Map<string, string>>(new Map());
  const [preparingFolder, setPreparingFolder] = useState(false);

  // Edição
  const [editingVideo, setEditingVideo] = useState<LibraryVideoItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Exclusão Unitária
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

  // Exclusão em Massa (Bulk Delete)
  const [selectedVideoIds, setSelectedVideoIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // Preview Player
  const [previewVideo, setPreviewVideo] = useState<LibraryVideoItem | null>(null);
  const [previewPlayback, setPreviewPlayback] = useState<{ playbackUrl: string; directUrl: string } | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  // Atualização de dados da API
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
      console.error("[VideoLibraryClientV2] Refresh Error:", err);
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  };

  // Polling automático para vídeos em processamento
  const hasPendingVideos = useMemo(
    () => videosList.some((v) => v.status === "UPLOADING" || v.status === "PROCESSING"),
    [videosList]
  );

  useEffect(() => {
    if (!hasPendingVideos) return;
    const interval = setInterval(() => {
      refreshData(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [hasPendingVideos]);

  // Inicialização da fila de upload em lote
  useEffect(() => {
    if (!queueRef.current) {
      const freeBytes = usage.isUnlimited
        ? Number.MAX_SAFE_INTEGER
        : Math.max(0, usage.quotaBytes - usage.usedBytes - usage.reservedBytes);

      queueRef.current = new BatchUploadQueue({
        freeQuotaBytes: freeBytes,
        onQueueUpdate: (items) => {
          setBatchItems([...items]);
        },
        onItemUpdate: (item) => {
          if (queueRef.current) {
            setBatchItems(queueRef.current.getItems());
          }
          // Envio de pasta: assim que o vídeo existe na biblioteca, vai para a pasta dele
          const targetFolder = pendingFolderRef.current.get(item.id);
          const libraryId = item.libraryVideoId || item.videoId;
          if (targetFolder && libraryId && /^[0-9a-f-]{36}$/i.test(libraryId)) {
            pendingFolderRef.current.delete(item.id);
            const vid = libraryId;
            moveVideosAction([vid], targetFolder)
              .then((r) => {
                if (r.ok) setFolderData((d) => ({ ...d, items: { ...d.items, [vid]: targetFolder } }));
              })
              .catch(() => {});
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
            setToast({
              type: "success",
              message: "Uploads concluídos! O processamento continua na biblioteca.",
            });
          } else if (hasFailures) {
            setToast({
              type: "error",
              message: "Alguns uploads falharam. Verifique os itens no gerenciador.",
            });
          }
        },
      });
    }
  }, []);

  // Atualizar cota livre na fila
  useEffect(() => {
    if (queueRef.current) {
      const freeBytes = usage.isUnlimited
        ? Number.MAX_SAFE_INTEGER
        : Math.max(0, usage.quotaBytes - usage.usedBytes - usage.reservedBytes);
      queueRef.current.updateFreeQuota(freeBytes);
    }
  }, [usage.quotaBytes, usage.usedBytes, usage.reservedBytes, usage.isUnlimited]);

  // Contagens e KPIs
  const stats = useMemo(() => {
    const total = videosList.length;
    const ready = videosList.filter((v) => v.status === "READY").length;
    const processing = videosList.filter(
      (v) => v.status === "PROCESSING" || v.status === "UPLOADING"
    ).length;
    const failed = videosList.filter((v) => v.status === "FAILED").length;
    const active = videosList.filter((v) => v.active !== false).length;
    const inactive = videosList.filter((v) => v.active === false).length;
    // Vídeos prontos que ainda não estão ligados a nenhum produto (quem compra não recebe)
    const unlinkedReady = videosList.filter(
      (v) => v.status === "READY" && getVideoAssignedCount(v) === 0
    ).length;
    return { total, ready, processing, failed, active, inactive, unlinkedReady };
  }, [videosList]);

  // Filtragem
  const folderFail = (error: string) => setToast({ type: "error", message: error });

  const handleSaveFolderName = async (name: string) => {
    if (!folderNameModal) return;
    setFolderBusy(true);
    if (folderNameModal.mode === "create") {
      const r = await createFolderAction(name, currentFolder);
      setFolderBusy(false);
      if (!r.ok || !r.data) return folderFail(r.ok ? "Não foi possível criar." : r.error);
      const id = r.data;
      setFolderData((d) => ({ ...d, folders: [...d.folders, { id, parentId: currentFolder, name, position: d.folders.length }] }));
      setToast({ type: "success", message: `Pasta “${name}” criada.` });
    } else if (folderNameModal.folder) {
      const target = folderNameModal.folder;
      const r = await renameFolderAction(target.id, name);
      setFolderBusy(false);
      if (!r.ok) return folderFail(r.error);
      setFolderData((d) => ({ ...d, folders: d.folders.map((f) => (f.id === target.id ? { ...f, name } : f)) }));
    }
    setFolderNameModal(null);
  };

  const handleDeleteFolder = async () => {
    if (!folderToDelete) return;
    setFolderBusy(true);
    // A pasta, as subpastas e todos os vídeos dentro delas
    const gone = new Set<string>([folderToDelete.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of folderData.folders) if (f.parentId && gone.has(f.parentId) && !gone.has(f.id)) { gone.add(f.id); grew = true; }
    }
    const videoIds = Object.entries(folderData.items).filter(([, fid]) => gone.has(fid)).map(([vid]) => vid);
    let deleted = 0;
    for (let i = 0; i < videoIds.length; i += 50) {
      try {
        const res = await fetch("/api/seller/videos/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoIds: videoIds.slice(i, i + 50), force: true }),
        });
        const data = await res.json().catch(() => ({}));
        deleted += Number(data?.successCount) || 0;
      } catch {}
    }
    const r = await deleteFolderAction(folderToDelete.id);
    setFolderBusy(false);
    if (!r.ok) {
      if (videoIds.length) refreshData();
      return folderFail(r.error);
    }
    setFolderData((d) => {
      const items = Object.fromEntries(Object.entries(d.items).filter(([, fid]) => !gone.has(fid)));
      return { ...d, folders: d.folders.filter((f) => !gone.has(f.id)), items };
    });
    if (videoIds.length) refreshData();
    if (currentFolder === folderToDelete.id) setCurrentFolder(folderToDelete.parentId ?? null);
    const failed = videoIds.length - deleted;
    setToast(
      failed > 0
        ? { type: "error", message: `Pasta apagada com ${deleted} vídeo(s). ${failed} vídeo(s) não puderam ser apagados e ficaram na biblioteca.` }
        : { type: "success", message: videoIds.length ? `Pasta apagada com ${deleted} vídeo(s).` : "Pasta apagada." }
    );
    setFolderToDelete(null);
  };

  const handleMoveVideos = async (ids: string[], folderId: string | null) => {
    if (!ids.length) return;
    setFolderBusy(true);
    const r = await moveVideosAction(ids, folderId);
    setFolderBusy(false);
    if (!r.ok) return folderFail(r.error);
    setFolderData((d) => {
      const items = { ...d.items };
      for (const id of ids) {
        if (folderId) items[id] = folderId;
        else delete items[id];
      }
      return { ...d, items };
    });
    const name = folderId ? folderData.folders.find((f) => f.id === folderId)?.name : "Biblioteca";
    setToast({ type: "success", message: `${ids.length} ${ids.length === 1 ? "vídeo movido" : "vídeos movidos"} para “${name}”.` });
    setMoveIds(null);
    setSelectedVideoIds(new Set());
  };

  const handleMoveFolders = async (ids: string[], parentId: string | null) => {
    if (!ids.length) return;
    setFolderBusy(true);
    const r = await moveFoldersAction(ids, parentId);
    setFolderBusy(false);
    if (!r.ok) return folderFail(r.error);
    const moved = new Set(ids);
    setFolderData((d) => ({ ...d, folders: d.folders.map((f) => (moved.has(f.id) && f.id !== parentId ? { ...f, parentId } : f)) }));
    const name = parentId ? folderData.folders.find((f) => f.id === parentId)?.name : "Biblioteca";
    const n = r.data ?? ids.length;
    setToast({ type: "success", message: `${n} ${n === 1 ? "pasta movida" : "pastas movidas"} para “${name}”.` });
    setMoveFolderIds(null);
    setPickedFolders(new Set());
  };

  /** Arrastar: leva o vídeo (ou todos os selecionados, se ele estiver entre eles). */
  const dragProps = (videoId: string) =>
    canMove
      ? {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            const ids = selectedVideoIds.has(videoId) ? Array.from(selectedVideoIds) : [videoId];
            e.dataTransfer.setData("application/x-webgran-videos", JSON.stringify(ids));
            e.dataTransfer.effectAllowed = "move";
          },
        }
      : {};

  const filteredVideos = useMemo(() => {
    const list = videosList.filter((video) => {
      const query = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !query ||
        video.title.toLowerCase().includes(query) ||
        (video.description && video.description.toLowerCase().includes(query)) ||
        video.id.toLowerCase().includes(query);

      const matchesStatus =
        statusFilter === "ALL" ? true : video.status === statusFilter;

      const matchesActive =
        activeFilter === "ALL"
          ? true
          : activeFilter === "ACTIVE"
          ? video.active !== false
          : video.active === false;

      const assigned = getVideoAssignedCount(video);
      const matchesLink =
        linkFilter === "ALL" ? true : linkFilter === "UNLINKED" ? assigned === 0 : assigned > 0;

      // Com pastas ligadas e sem busca: só os vídeos da pasta aberta (raiz = sem pasta)
      const matchesFolder =
        !foldersEnabled || query ? true : (folderData.items[video.id] ?? null) === currentFolder;

      return matchesSearch && matchesStatus && matchesActive && matchesLink && matchesFolder;
    });
    if (sortOrder !== "NAME") return list;
    const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
    return [...list].sort((a, b) => collator.compare(a.title || "", b.title || ""));
  }, [videosList, searchQuery, statusFilter, activeFilter, linkFilter, foldersEnabled, folderData.items, currentFolder, sortOrder]);

  // Contagem de filtros ativos
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchQuery.trim()) count++;
    if (statusFilter !== "ALL") count++;
    if (activeFilter !== "ALL") count++;
    if (linkFilter !== "ALL") count++;
    return count;
  }, [searchQuery, statusFilter, activeFilter, linkFilter]);

  const handleClearFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setActiveFilter("ALL");
    setLinkFilter("ALL");
  };

  // Handlers de Upload em Lote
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

  type FolderEntry = { file: File; dir: string[] };
  const isVideoFile = (file: File) =>
    (file.type && file.type.startsWith("video/")) || /\.(mp4|mov|mkv|avi|webm|m4v|3gp|flv)$/i.test(file.name);

  /** Botão "Enviar uma pasta": o caminho de cada arquivo vem do webkitRelativePath. */
  const handleFolderSelect = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    const entries = Array.from(filesList).map((file) => {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || "";
      return { file, dir: rel.split("/").slice(0, -1).filter(Boolean) };
    });
    return uploadFolderEntries(entries);
  };

  /** Lê recursivamente as pastas (e arquivos) arrastadas para o modal. */
  const readDroppedEntries = async (dt: DataTransfer): Promise<FolderEntry[]> => {
    type Entry = {
      isFile: boolean;
      isDirectory: boolean;
      name: string;
      file?: (cb: (f: File) => void, err: (e: unknown) => void) => void;
      createReader?: () => { readEntries: (cb: (list: Entry[]) => void, err: (e: unknown) => void) => void };
    };
    const out: FolderEntry[] = [];
    const walk = async (entry: Entry, dir: string[]): Promise<void> => {
      if (entry.isFile && entry.file) {
        const file = await new Promise<File>((res, rej) => entry.file!(res, rej));
        out.push({ file, dir });
      } else if (entry.isDirectory && entry.createReader) {
        const reader = entry.createReader();
        const children: Entry[] = [];
        // readEntries devolve no máximo ~100 por vez: lê até acabar
        for (;;) {
          const batch = await new Promise<Entry[]>((res, rej) => reader.readEntries(res, rej));
          if (!batch.length) break;
          children.push(...batch);
        }
        for (const child of children) await walk(child, [...dir, entry.name]);
      }
    };
    const roots: Entry[] = [];
    for (const item of Array.from(dt.items || [])) {
      const entry = (item as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.();
      if (entry) roots.push(entry);
    }
    if (!roots.length) return Array.from(dt.files || []).map((file) => ({ file, dir: [] }));
    for (const root of roots) await walk(root, []);
    return out;
  };

  const [isDraggingUpload, setIsDraggingUpload] = useState(false);
  const handleUploadDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingUpload(false);
    try {
      const entries = await readDroppedEntries(e.dataTransfer);
      await uploadFolderEntries(entries);
    } catch {
      setRejectedFilesMessages(["Não foi possível ler os arquivos arrastados."]);
    }
  };

  /**
   * Envia vídeos vindos de uma ou várias pastas (com subpastas).
   * Com pastas liberadas, recria as pastas na biblioteca (dentro da pasta aberta)
   * e cada vídeo vai para a pasta correspondente.
   */
  const uploadFolderEntries = async (all: FolderEntry[]) => {
    if (!all.length) return;
    const videos = all.filter((e) => isVideoFile(e.file));
    const ignored = all.length - videos.length;
    setRejectedFilesMessages(ignored > 0 ? [`${ignored} ${ignored === 1 ? "arquivo que não é vídeo foi ignorado" : "arquivos que não são vídeo foram ignorados"}.`] : []);
    if (!videos.length) {
      setRejectedFilesMessages(["Nenhum vídeo encontrado no que foi enviado."]);
      return;
    }
    if (!queueRef.current) return;

    const dirByFile = new Map<File, string[]>(videos.map((v) => [v.file, v.dir]));
    let pathToFolder: Record<string, string> = {};
    if (canMove) {
      const unique = new Map<string, string[]>();
      for (const v of videos) if (v.dir.length) unique.set(v.dir.join("/"), v.dir);
      if (unique.size) {
        setPreparingFolder(true);
        const r = await ensureFolderPathsAction(currentFolder, Array.from(unique.values()));
        setPreparingFolder(false);
        if (r.ok && r.data) {
          pathToFolder = r.data;
          const fresh = await listFoldersAction();
          if (fresh.ok && fresh.data) setFolderData(fresh.data);
        } else if (!r.ok) {
          setRejectedFilesMessages((m) => [...m, `Pastas não criadas (${r.error}). Os vídeos vão para a biblioteca sem pasta.`]);
        }
      }
    }

    const res = queueRef.current.addFiles(videos.map((v) => v.file));
    for (const item of res.added) {
      const folderId = pathToFolder[(dirByFile.get(item.file) || []).join("/")];
      if (folderId) pendingFolderRef.current.set(item.id, folderId);
    }
    if (res.rejected.length > 0) setRejectedFilesMessages((m) => [...m, ...res.rejected]);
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
    if (queueRef.current) queueRef.current.removeItem(id);
  };

  const handleRetryBatchItem = (id: string) => {
    if (queueRef.current) queueRef.current.retryItem(id);
  };

  // Handlers de Edição
  const handleOpenEdit = (video: LibraryVideoItem) => {
    setEditingVideo(video);
    setEditTitle(video.title);
    setEditDescription(video.description || "");
  };

  const handleSaveEdit = async () => {
    if (!editingVideo) return;
    if (!editTitle.trim()) {
      setToast({ type: "error", message: "O título do vídeo não pode ficar vazio." });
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

      setToast({ type: "success", message: "Vídeo atualizado com sucesso!" });
      setEditingVideo(null);
      refreshData();
    } catch (err: any) {
      setToast({ type: "error", message: err.message || "Erro ao salvar alterações." });
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Alternar Ativo/Inativo
  const handleToggleActive = async (video: LibraryVideoItem) => {
    const newActiveState = video.active === false ? true : false;
    try {
      const res = await fetch(`/api/seller/videos/${video.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: newActiveState }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Erro ao alterar visibilidade do vídeo.");
      }
      setVideosList((prev) =>
        prev.map((v) => (v.id === video.id ? { ...v, active: newActiveState } : v))
      );
      setToast({
        type: "success",
        message: `Vídeo ${newActiveState ? "ativado" : "desativado"} com sucesso.`,
      });
    } catch (err: any) {
      setToast({ type: "error", message: err.message || "Erro ao atualizar status." });
    }
  };

  // Exclusão Unitária
  const handleOpenDelete = (video: LibraryVideoItem) => {
    setDeletingVideo(video);
    const assignedCount =
      video.assignedProductsCount || video.assignmentCount || video.assignments?.length || 0;
    if (assignedCount > 0) {
      setDeleteWarningInfo({
        isAssigned: true,
        assignedCount,
        products:
          video.assignments?.map((a) => ({
            id: a.productId,
            title: a.productTitle || "Produto vinculado",
          })) || [],
      });
    } else {
      setDeleteWarningInfo(null);
    }
  };

  const handleConfirmDelete = async (force = false) => {
    if (!deletingVideo) return;
    setIsDeleting(true);

    if (queueRef.current) {
      const queueItems = queueRef.current.getItems();
      const matched = queueItems.find(
        (it) => it.videoId === deletingVideo.id || it.bunnyVideoId === deletingVideo.bunnyVideoId
      );
      if (
        matched &&
        (matched.status === "UPLOADING" ||
          matched.status === "CREATING_SESSION" ||
          matched.status === "QUEUED")
      ) {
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

      setToast({ type: "success", message: "Vídeo excluído da biblioteca!" });
      setSelectedVideoIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingVideo.id);
        return next;
      });
      setDeletingVideo(null);
      setDeleteWarningInfo(null);
      refreshData();
    } catch (err: any) {
      setToast({ type: "error", message: err.message || "Erro ao excluir vídeo." });
    } finally {
      setIsDeleting(false);
    }
  };

  // Exclusão em Massa (Bulk)
  const handleToggleSelect = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedVideoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isAllFilteredSelected =
    filteredVideos.length > 0 && filteredVideos.every((v) => selectedVideoIds.has(v.id));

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
        for (const v of filteredVideos) next.add(v.id);
        return next;
      });
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedVideoIds.size === 0) return;
    setIsBulkDeleting(true);

    try {
      // A API aceita até 50 por chamada: exclui em lotes
      const allIds = Array.from(selectedVideoIds);
      let ok = 0;
      let lastError = "";
      for (let i = 0; i < allIds.length; i += 50) {
        const res = await fetch("/api/seller/videos/bulk-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ videoIds: allIds.slice(i, i + 50), force: true }),
        });
        const data = await res.json();
        if (!data.results && !data.success && data.error) {
          lastError = data.error;
          continue;
        }
        ok += data.successCount || 0;
      }
      if (!ok && lastError) throw new Error(lastError);

      setToast({
        type: "success",
        message: `${ok} vídeo(s) excluído(s) com sucesso.`,
      });
      setSelectedVideoIds(new Set());
      setIsBulkDeleteModalOpen(false);
      refreshData();
    } catch (err: any) {
      setToast({ type: "error", message: err.message || "Erro na exclusão em lote." });
    } finally {
      setIsBulkDeleting(false);
    }
  };

  // Preview Player
  const handleOpenPreview = async (video: LibraryVideoItem) => {
    if (video.status !== "READY") {
      setToast({ type: "info", message: "Este vídeo ainda está sendo processado." });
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
      setToast({ type: "error", message: err.message || "Erro ao abrir preview." });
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
    if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
    return `${mb.toFixed(1)} MB`;
  };

  // Se não possuir plano de vídeo e não for ilimitado, renderiza tela de contratação
  if (!usage.hasVideoSubscription && !usage.isUnlimited) {
    return (
      <div className="wg-bot-surface wg-tight-corners w-full space-y-6 pb-16">
        {!hideHeader && (
          <SellerPageHeader
            portalId="seller-page-header-portal"
            title="Biblioteca de Vídeos"
            subtitle="Habilite o armazenamento em nuvem para entregar conteúdos e vídeos aos seus clientes."
          />
        )}
        <InlineVideoLibraryOnboarding onSubscriptionSuccess={() => refreshData()} />
      </div>
    );
  }

  const isUnlimited = Boolean(usage.isUnlimited);
  const isOverQuota = !isUnlimited && usage.usedGB > usage.quotaGB;
  const isFull = !isUnlimited && (usage.percentage >= 100 || isOverQuota);
  const isNearFull = !isUnlimited && usage.percentage >= 90 && usage.percentage < 100;

  return (
    <div className="wg-bot-surface wg-tight-corners space-y-6 w-full min-w-0 pb-16">
      {/* 1. Header fixo no topo do painel (portal), igual a Pedidos e Financeiro */}
      {!hideHeader && (
        <SellerPageHeader
          portalId="seller-page-header-portal"
          title="Biblioteca de Vídeos"
          badge={<HeaderMeta value={stats.total} label={stats.total === 1 ? "vídeo cadastrado" : "vídeos cadastrados"} />}
          subtitle="Gerencie seus vídeos na nuvem com entrega segura e streaming de alta velocidade."
          actions={
            <>
              <Button
                variant="secondary"
                size="md"
                leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-blue-400" : ""}`} />}
                onClick={() => refreshData()}
                disabled={isRefreshing}
                className="text-xs rounded-md!"
              >
                Atualizar
              </Button>
              <Button
                variant="primary"
                size="md"
                leftIcon={<Plus className="w-4 h-4 stroke-[2.5]" />}
                onClick={() => setIsUploadModalOpen(true)}
                className="rounded-md!"
              >
                Adicionar vídeo
              </Button>
            </>
          }
        />
      )}

      {/* 2. Barra de Armazenamento V2 */}
      {(() => {
        // Conta proprietária: sem bloqueio de envio, exibida contra uma capacidade de 25 TB
        const OWNER_CAPACITY_GB = 25 * 1000;
        const capGB = isUnlimited ? OWNER_CAPACITY_GB : usage.quotaGB;
        const pct = capGB > 0 ? (usage.usedGB / capGB) * 100 : 0;
        const freeGB = Math.max(capGB - usage.usedGB, 0);
        const fmt = (gb: number) =>
          gb >= 1000
            ? `${(gb / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} TB`
            : `${gb.toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} GB`;
        const fill = isFull ? "bg-red-500" : isNearFull ? "bg-amber-500" : "bg-[#3b82f6]";
        return (
          <Card padding="md" className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 shrink-0 rounded-[8px] bg-[#3b82f6]/10 border border-[#3b82f6]/25 flex items-center justify-center">
                  <HardDrive className="w-4 h-4 text-[#3b82f6]" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#71717a]">
                    Armazenamento · {isUnlimited ? "Proprietário" : usage.planName || "Ativo"}
                    {usage.planPriceCents ? ` · R$ ${(usage.planPriceCents / 100).toFixed(2).replace(".", ",")}/mês` : ""}
                  </p>
                  <p className="text-[15px] font-semibold text-white tabular-nums">
                    {fmt(usage.usedGB)} <span className="text-[#71717a] font-normal">de {fmt(capGB)}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[13px] font-semibold text-white tabular-nums">
                  {pct < 0.1 && usage.usedGB > 0 ? "<0,1" : pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
                </span>
                {!isUnlimited && (
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Sparkles className="w-3.5 h-3.5 text-blue-400" />}
                    onClick={() => setIsVideoPlanModalOpen(true)}
                    className="text-xs"
                  >
                    Fazer upgrade
                  </Button>
                )}
              </div>
            </div>

            {/* Barra com marcas de 25% */}
            <div className="relative h-3 w-full rounded-[4px] bg-white/[0.05] border border-white/[0.06] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label="Uso do armazenamento">
              <div
                className={`h-full ${fill} transition-all duration-500`}
                style={{ width: `${Math.min(Math.max(pct, usage.usedGB > 0 ? 0.6 : 0), 100)}%` }}
              />
              {[25, 50, 75].map((m) => (
                <span key={m} aria-hidden="true" className="absolute top-0 bottom-0 w-px bg-white/[0.08]" style={{ left: `${m}%` }} />
              ))}
            </div>

            <div className="flex justify-between items-center text-[12px] text-[#71717a] tabular-nums">
              <span>
                <span className="inline-block w-2 h-2 rounded-[2px] bg-[#3b82f6] mr-1.5 align-middle" />
                Usado {fmt(usage.usedGB)}
              </span>
              <span>{fmt(freeGB)} livres</span>
            </div>
          </Card>
        );
      })()}

      {/* 2.1 Aviso: vídeos prontos sem produto (não são entregues a quem compra) */}
      {stats.unlinkedReady > 0 && linkFilter !== "UNLINKED" && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-[#f59e0b]/30 bg-[#f59e0b]/[0.08] px-4 py-3"
        >
          <span className="flex-1 min-w-[240px] text-sm text-[#fcd34d]">
            {stats.unlinkedReady === 1
              ? "1 vídeo pronto ainda não está ligado a nenhum produto. Quem compra não recebe esse vídeo."
              : `${stats.unlinkedReady} vídeos prontos ainda não estão ligados a nenhum produto. Quem compra não recebe esses vídeos.`}
          </span>
          <button
            type="button"
            onClick={() => setLinkFilter("UNLINKED")}
            className="text-xs font-semibold text-[#1c1405] bg-[#fbbf24] hover:bg-[#fcd34d] rounded-lg px-3 py-2 cursor-pointer transition-colors"
          >
            Ver não vinculados
          </button>
        </div>
      )}

      {/* 3. Métricas / StatCards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Total de Vídeos"
          value={stats.total}
          accent="blue"
          icon={<Film className="w-5 h-5" />}
          subtext="Vídeos na biblioteca"
        />
        <StatCard
          label="Vídeos Prontos"
          value={stats.ready}
          accent="green"
          icon={<CheckCircle2 className="w-5 h-5" />}
          subtext="Prontos para streaming"
        />
        <StatCard
          label="Em Processamento"
          value={stats.processing}
          accent="amber"
          icon={<Loader2 className="w-5 h-5" />}
          subtext="Aguardando otimização"
        />
        <StatCard
          label="Armazenamento"
          value={`${usage.usedGB.toFixed(1)} GB`}
          accent="purple"
          icon={<HardDrive className="w-5 h-5" />}
          subtext={isUnlimited ? "Plano ilimitado" : `${usage.freeGB.toFixed(1)} GB livres`}
        />
      </div>

      {/* 4. Toolbar Completa */}
      <Toolbar
        searchSlot={
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            onClear={() => setSearchQuery("")}
            placeholder={`Buscar em ${videosList.length} vídeos por título ou descrição...`}
          />
        }
        filterSlot={
          <>
            {/* Filtro por Status Bunny */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filtrar por Status"
              className="h-10 bg-[#16161a] border border-[#26262a] hover:border-[#3a3a40] focus:border-[#3b82f6] text-xs text-[#f4f4f5] rounded-xl px-3 transition-colors outline-none cursor-pointer"
            >
              <option value="ALL">Todos os status</option>
              <option value="READY">Prontos</option>
              <option value="PROCESSING">Processando</option>
              <option value="UPLOADING">Enviando</option>
              <option value="FAILED">Com Erro</option>
            </select>

            {/* Filtro por Visibilidade */}
            <select
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
              aria-label="Filtrar por Visibilidade"
              className="h-10 bg-[#16161a] border border-[#26262a] hover:border-[#3a3a40] focus:border-[#3b82f6] text-xs text-[#f4f4f5] rounded-xl px-3 transition-colors outline-none cursor-pointer"
            >
              <option value="ALL">Todas visibilidades</option>
              <option value="ACTIVE">Ativos</option>
              <option value="INACTIVE">Inativos</option>
            </select>

            {/* Filtro por vínculo com produto */}
            <select
              value={linkFilter}
              onChange={(e) => setLinkFilter(e.target.value as "ALL" | "UNLINKED" | "LINKED")}
              aria-label="Filtrar por vínculo com produto"
              className="h-10 bg-[#16161a] border border-[#26262a] hover:border-[#3a3a40] focus:border-[#3b82f6] text-xs text-[#f4f4f5] rounded-xl px-3 transition-colors outline-none cursor-pointer"
            >
              <option value="ALL">Com e sem produto</option>
              <option value="UNLINKED">Não vinculados</option>
              <option value="LINKED">Vinculados a produto</option>
            </select>

            {/* Ordem dos vídeos */}
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as "NAME" | "RECENT")}
              aria-label="Ordenar vídeos"
              className="h-10 bg-[#16161a] border border-[#26262a] hover:border-[#3a3a40] focus:border-[#3b82f6] text-xs text-[#f4f4f5] rounded-xl px-3 transition-colors outline-none cursor-pointer"
            >
              <option value="NAME">Ordem numérica (1, 2, 3…)</option>
              <option value="RECENT">Mais recentes primeiro</option>
            </select>

            {/* Botão Selecionar Todos Exibidos */}
            {filteredVideos.length > 0 && (
              <Button
                variant={isAllFilteredSelected ? "secondary" : "ghost"}
                size="sm"
                onClick={handleSelectAllFiltered}
                leftIcon={<Check className="w-3.5 h-3.5" />}
                className="text-xs"
              >
                {isAllFilteredSelected ? "Desmarcar todos" : "Selecionar todos"}
              </Button>
            )}

            {/* Botão Limpar Filtros */}
            {activeFiltersCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearFilters}
                leftIcon={<RotateCcw className="w-3.5 h-3.5 text-[#9a9aa2]" />}
                className="text-xs text-[#9a9aa2] hover:text-[#f4f4f5]"
              >
                Limpar ({activeFiltersCount})
              </Button>
            )}
          </>
        }
        actionSlot={
          <div className="flex items-center gap-2">
            <span className="text-xs text-[#71717a] tabular-nums hidden sm:inline-block">
              {filteredVideos.length} de {videosList.length}
            </span>
            <div className="flex items-center bg-[#16161a] p-1 rounded-xl border border-[#26262a]">
              <IconButton
                size="sm"
                variant={viewMode === "grid" ? "secondary" : "ghost"}
                icon={<LayoutGrid className="w-4 h-4" />}
                aria-label="Visualização em Grade"
                onClick={() => setViewMode("grid")}
                className={viewMode === "grid" ? "bg-[#26262a] text-white" : "text-[#71717a]"}
              />
              <IconButton
                size="sm"
                variant={viewMode === "list" ? "secondary" : "ghost"}
                icon={<List className="w-4 h-4" />}
                aria-label="Visualização em Lista"
                onClick={() => setViewMode("list")}
                className={viewMode === "list" ? "bg-[#26262a] text-white" : "text-[#71717a]"}
              />
            </div>
          </div>
        }
      />

      {/* Floating Action Bar para Exclusão em Massa */}
      {selectedVideoIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#16161a]/95 border border-red-500/40 backdrop-blur-xl px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-4 text-xs animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div className="flex items-center gap-2 text-white font-semibold">
            <span className="w-6 h-6 rounded-lg bg-red-600/20 border border-red-500/40 text-red-400 font-mono font-bold flex items-center justify-center text-xs">
              {selectedVideoIds.size}
            </span>
            <span>{selectedVideoIds.size === 1 ? "vídeo selecionado" : "vídeos selecionados"}</span>
          </div>

          <div className="h-4 w-px bg-[#26262a]" />

          <button
            onClick={() => setSelectedVideoIds(new Set())}
            className="text-[#9a9aa2] hover:text-white transition px-2 py-1 rounded-lg hover:bg-white/5 font-medium cursor-pointer"
          >
            Desmarcar todos
          </button>

          {canMove && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FolderInput className="w-3.5 h-3.5" />}
              onClick={() => setMoveIds(Array.from(selectedVideoIds))}
            >
              Mover para pasta
            </Button>
          )}

          <Button
            variant="danger"
            size="sm"
            leftIcon={<Trash2 className="w-3.5 h-3.5" />}
            onClick={() => setIsBulkDeleteModalOpen(true)}
          >
            Excluir selecionados
          </Button>
        </div>
      )}

      {/* Pastas (caminho + pastas da pasta aberta) */}
      {foldersEnabled && !searchQuery.trim() && (
        <FolderBrowser
          folders={folderData.folders}
          items={folderData.items}
          current={currentFolder}
          ready={folderData.ready}
          onOpen={(id) => {
            setCurrentFolder(id);
            setSelectedVideoIds(new Set());
            setPickedFolders(new Set());
          }}
          onCreate={() => setFolderNameModal({ mode: "create" })}
          onRename={(f) => setFolderNameModal({ mode: "rename", folder: f })}
          onDelete={(f) => setFolderToDelete(f)}
          onDropVideos={(ids, folderId) => handleMoveVideos(ids, folderId)}
          selected={pickedFolders}
          onSelect={setPickedFolders}
          onMoveSelected={() => setMoveFolderIds(Array.from(pickedFolders))}
          onDropFolders={(ids, folderId) => handleMoveFolders(ids, folderId)}
        />
      )}

      <BodyPortal>
      {folderNameModal && (
        <FolderNameModal
          title={folderNameModal.mode === "create" ? (currentFolder ? "Nova subpasta" : "Nova pasta") : "Renomear pasta"}
          initial={folderNameModal.folder?.name || ""}
          busy={folderBusy}
          onClose={() => setFolderNameModal(null)}
          onSave={handleSaveFolderName}
        />
      )}
      {folderToDelete && (
        <ConfirmDeleteFolderModal
          folder={folderToDelete}
          count={countInFolder(folderData.folders, folderData.items, folderToDelete.id)}
          busy={folderBusy}
          onClose={() => setFolderToDelete(null)}
          onConfirm={handleDeleteFolder}
        />
      )}
      {moveIds && (
        <MoveToFolderModal
          folders={folderData.folders}
          count={moveIds.length}
          current={moveIds.length === 1 ? folderData.items[moveIds[0]] ?? null : currentFolder}
          busy={folderBusy}
          onClose={() => setMoveIds(null)}
          onMove={(fid) => handleMoveVideos(moveIds, fid)}
        />
      )}

      {moveFolderIds && (
        <MoveToFolderModal
          kind="folder"
          folders={folderData.folders}
          count={moveFolderIds.length}
          current={currentFolder}
          blocked={new Set(moveFolderIds.flatMap((id) => Array.from(folderAndDescendants(folderData.folders, id))))}
          busy={folderBusy}
          onClose={() => setMoveFolderIds(null)}
          onMove={(fid) => handleMoveFolders(moveFolderIds, fid)}
        />
      )}
      </BodyPortal>

      {/* 5. Conteúdo: Grade, Lista ou Estado Vazio */}
      {filteredVideos.length === 0 && foldersEnabled && !searchQuery.trim() && videosList.length > 0 && activeFiltersCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.1] p-8 text-center text-[13px] text-[#71717a]">
          {currentFolder ? "Pasta vazia. Arraste vídeos para cá ou use “Mover para pasta” no menu do vídeo." : "Todos os vídeos estão em pastas."}
        </div>
      ) : filteredVideos.length === 0 ? (
        <EmptyState
          icon={videosList.length === 0 ? <Film className="w-8 h-8" /> : <Clock className="w-8 h-8" />}
          title={videosList.length === 0 ? "Nenhum vídeo na biblioteca" : "Nenhum vídeo encontrado"}
          description={
            videosList.length === 0
              ? "Faça upload dos seus primeiros vídeos para utilizá-los na entrega e catálogo de produtos digitais."
              : "Nenhum vídeo corresponde aos termos da busca ou aos filtros aplicados. Tente ajustar os filtros."
          }
          action={
            videosList.length === 0
              ? {
                  label: "Adicionar primeiro vídeo",
                  icon: <Plus className="w-4 h-4" />,
                  onClick: () => setIsUploadModalOpen(true),
                }
              : {
                  label: "Limpar filtros",
                  icon: <RotateCcw className="w-4 h-4" />,
                  onClick: handleClearFilters,
                }
          }
        />
      ) : viewMode === "grid" ? (
        /* Visualização em Grade */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {filteredVideos.map((video) => {
            const isReady = video.status === "READY";
            const isProcessing = video.status === "PROCESSING";
            const isUploading = video.status === "UPLOADING";
            const isFailed = video.status === "FAILED";
            const isSelected = selectedVideoIds.has(video.id);
            const assignedCount =
              video.assignedProductsCount || video.assignmentCount || video.assignments?.length || 0;

            const menuItems = [
              ...(isReady
                ? [
                    {
                      id: "preview",
                      label: "Visualizar vídeo",
                      icon: <Play className="w-4 h-4 text-blue-400" />,
                      onClick: () => handleOpenPreview(video),
                    },
                    ...(canDeepLink
                      ? [
                        {
                          id: "deeplink",
                          label: "Gerar Deep Link",
                          icon: <LinkIcon className="w-4 h-4 text-purple-400" />,
                          onClick: () => setDeepLinkModalVideo(video),
                        },
                        ]
                      : []),
                  ]
                : []),
              {
                id: "edit",
                label: "Editar detalhes",
                icon: <Edit2 className="w-4 h-4 text-[#9a9aa2]" />,
                onClick: () => handleOpenEdit(video),
              },
              ...(canMove
                ? [
                    {
                      id: "move",
                      label: "Mover para pasta…",
                      icon: <FolderInput className="w-4 h-4 text-[#60a5fa]" />,
                      onClick: () => setMoveIds([video.id]),
                    },
                  ]
                : []),
              {
                id: "toggle-active",
                label: video.active !== false ? "Desativar vídeo" : "Ativar vídeo",
                icon: <Power className="w-4 h-4 text-[#9a9aa2]" />,
                onClick: () => handleToggleActive(video),
              },
              {
                id: "delete",
                label: "Excluir vídeo",
                icon: <Trash2 className="w-4 h-4 text-[#f87171]" />,
                danger: true,
                onClick: () => handleOpenDelete(video),
              },
            ];

            return (
              <Card
                key={video.id}
                {...dragProps(video.id)}
                padding="none"
                interactive
                className={`flex flex-col justify-between overflow-hidden group space-y-0 ${
                  isSelected ? "border-red-500/50 bg-red-950/10" : ""
                }`}
              >
                {/* Thumbnail 16:9 */}
                <div
                  className="relative aspect-video w-full bg-[#16161a] overflow-hidden border-b border-[#26262a] cursor-pointer"
                  onClick={() => isReady && handleOpenPreview(video)}
                >
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#71717a] gap-1">
                      <Film className="w-7 h-7 text-[#52525b]" />
                      <span className="text-[10px]">Sem thumbnail</span>
                    </div>
                  )}

                  {/* Play Overlay */}
                  {isReady && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-lg">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </div>
                  )}

                  {/* Badges Superiores */}
                  <div className="absolute top-2 left-2 z-10 flex flex-wrap items-center gap-1.5">
                    {isReady && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 backdrop-blur-md">
                        PRONTO
                      </span>
                    )}
                    {isProcessing && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30 backdrop-blur-md flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> PROCESSANDO
                      </span>
                    )}
                    {isUploading && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30 backdrop-blur-md flex items-center gap-1">
                        <Upload className="w-3 h-3" /> ENVIANDO
                      </span>
                    )}
                    {isFailed && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/30 backdrop-blur-md">
                        ERRO
                      </span>
                    )}
                  </div>

                  {/* Checkbox de Seleção */}
                  <div
                    onClick={(e) => handleToggleSelect(video.id, e)}
                    className={`absolute top-2 right-2 z-20 w-6 h-6 rounded-lg backdrop-blur-md border flex items-center justify-center cursor-pointer transition shadow-md ${
                      isSelected
                        ? "bg-red-600 border-red-500 text-white"
                        : "bg-black/60 hover:bg-black/80 border-white/20 text-transparent"
                    }`}
                    title={isSelected ? "Desmarcar vídeo" : "Selecionar vídeo"}
                  >
                    <Check className={`w-3.5 h-3.5 stroke-[3] ${isSelected ? "opacity-100" : "opacity-0"}`} />
                  </div>

                  {/* Duração no Canto Inferior Direito */}
                  {video.durationSeconds && video.durationSeconds > 0 && (
                    <div className="absolute bottom-2 right-2 bg-black/80 backdrop-blur-md text-[#f4f4f5] text-[10px] font-mono px-1.5 py-0.5 rounded border border-white/10">
                      {formatDuration(video.durationSeconds)}
                    </div>
                  )}
                </div>

                {/* Conteúdo do Card */}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        className="text-xs font-semibold text-[#f4f4f5] truncate group-hover:text-blue-400 transition-colors"
                        title={video.title}
                      >
                        {video.title}
                      </h3>
                    </div>
                    {video.description && (
                      <p className="text-[11px] text-[#9a9aa2] line-clamp-2 leading-relaxed">
                        {video.description}
                      </p>
                    )}
                  </div>

                  {/* Metadados: Tamanho e Produtos */}
                  <div className="pt-2 border-t border-[#26262a] flex items-center justify-between text-[11px] text-[#71717a] font-mono">
                    <span>{formatFileSize(video.fileSizeBytes)}</span>
                    <span className="flex items-center gap-1 text-[#9a9aa2] font-sans">
                      <Layers className="w-3 h-3 text-blue-400" />
                      {assignedCount > 0 ? `${assignedCount} produto(s)` : "Avulso"}
                    </span>
                  </div>

                  {/* Rodapé de Ações */}
                  <div className="pt-2 border-t border-[#26262a] flex items-center justify-between gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleActive(video)}
                      className={`text-xs ${
                        video.active !== false
                          ? "text-[#9a9aa2] hover:text-[#f4f4f5]"
                          : "text-amber-400 hover:text-amber-300"
                      }`}
                    >
                      {video.active !== false ? "Ativo" : "Pausado"}
                    </Button>

                    <RowMenu
                      items={menuItems}
                      ariaLabel={`Ações para o vídeo ${video.title}`}
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* Visualização em Lista / Tabela */
        <Card padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#26262a] bg-[#121215] text-[11px] font-semibold text-[#71717a] uppercase tracking-wider">
                  <th className="py-3 px-3 w-10 text-center">Sel</th>
                  <th className="py-3 px-4">Vídeo</th>
                  <th className="py-3 px-4">Duração</th>
                  <th className="py-3 px-4">Tamanho</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Produtos</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26262a] text-xs">
                {filteredVideos.map((video) => {
                  const isReady = video.status === "READY";
                  const isSelected = selectedVideoIds.has(video.id);
                  const assignedCount =
                    video.assignedProductsCount || video.assignmentCount || video.assignments?.length || 0;

                  const menuItems = [
                    ...(isReady
                      ? [
                          {
                            id: "preview",
                            label: "Visualizar vídeo",
                            icon: <Play className="w-4 h-4 text-blue-400" />,
                            onClick: () => handleOpenPreview(video),
                          },
                          ...(canDeepLink
                            ? [
                              {
                                id: "deeplink",
                                label: "Gerar Deep Link",
                                icon: <LinkIcon className="w-4 h-4 text-purple-400" />,
                                onClick: () => setDeepLinkModalVideo(video),
                              },
                              ]
                            : []),
                        ]
                      : []),
                    {
                      id: "edit",
                      label: "Editar detalhes",
                      icon: <Edit2 className="w-4 h-4 text-[#9a9aa2]" />,
                      onClick: () => handleOpenEdit(video),
                    },
                    ...(canMove
                      ? [
                          {
                            id: "move",
                            label: "Mover para pasta…",
                            icon: <FolderInput className="w-4 h-4 text-[#60a5fa]" />,
                            onClick: () => setMoveIds([video.id]),
                          },
                        ]
                      : []),
                    {
                      id: "toggle-active",
                      label: video.active !== false ? "Desativar vídeo" : "Ativar vídeo",
                      icon: <Power className="w-4 h-4 text-[#9a9aa2]" />,
                      onClick: () => handleToggleActive(video),
                    },
                    {
                      id: "delete",
                      label: "Excluir vídeo",
                      icon: <Trash2 className="w-4 h-4 text-[#f87171]" />,
                      danger: true,
                      onClick: () => handleOpenDelete(video),
                    },
                  ];

                  return (
                    <tr
                      key={video.id}
                      className={`hover:bg-[#16161a] transition-colors ${
                        isSelected ? "bg-red-950/10" : ""
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-3 text-center">
                        <div
                          onClick={(e) => handleToggleSelect(video.id, e)}
                          className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition mx-auto ${
                            isSelected
                              ? "bg-red-600 border-red-500 text-white"
                              : "border-[#3a3a40] bg-[#16161a]"
                          }`}
                        >
                          <Check className={`w-3 h-3 stroke-[3] ${isSelected ? "opacity-100" : "opacity-0"}`} />
                        </div>
                      </td>

                      {/* Miniatura & Título */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-16 aspect-video rounded-lg bg-[#16161a] border border-[#26262a] overflow-hidden shrink-0 flex items-center justify-center cursor-pointer"
                            onClick={() => isReady && handleOpenPreview(video)}
                          >
                            {video.thumbnailUrl ? (
                              <img src={video.thumbnailUrl} alt={video.title} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            ) : (
                              <Film className="w-5 h-5 text-[#71717a]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="font-semibold text-[#f4f4f5] truncate block">
                              {video.title}
                            </span>
                            {video.description && (
                              <span className="text-[11px] text-[#71717a] line-clamp-1">
                                {video.description}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Duração */}
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-[#9a9aa2]">
                        {formatDuration(video.durationSeconds)}
                      </td>

                      {/* Tamanho */}
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-[#9a9aa2]">
                        {formatFileSize(video.fileSizeBytes)}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            video.status === "READY"
                              ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                              : video.status === "PROCESSING"
                              ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                              : video.status === "UPLOADING"
                              ? "bg-blue-500/15 text-blue-400 border-blue-500/30"
                              : "bg-red-500/15 text-red-400 border-red-500/30"
                          }`}
                        >
                          {video.status}
                        </span>
                      </td>

                      {/* Produtos */}
                      <td className="py-3 px-4 whitespace-nowrap text-[#9a9aa2]">
                        {assignedCount > 0 ? `${assignedCount} produto(s)` : "Avulso"}
                      </td>

                      {/* Ações */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {isReady && (
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={<Play className="w-3.5 h-3.5 text-blue-400" />}
                              aria-label={`Visualizar ${video.title}`}
                              onClick={() => handleOpenPreview(video)}
                            />
                          )}
                          <RowMenu
                            items={menuItems}
                            ariaLabel={`Ações para o vídeo ${video.title}`}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <BodyPortal>
      {/* 6. Modal de Upload Multi-Arquivo (Batch) */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#121215] border border-[#26262a] w-full max-w-2xl max-h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-5 py-4 border-b border-[#26262a] flex items-center justify-between bg-[#16161a]">
              <div>
                <h3 className="text-base font-bold text-[#f4f4f5]">Adicionar Vídeos</h3>
                <p className="text-xs text-[#9a9aa2] mt-0.5">
                  Selecione um ou vários arquivos de vídeo (MP4, MOV, WebM, MKV).
                </p>
              </div>
              <IconButton
                size="sm"
                variant="ghost"
                icon={<X className="w-5 h-5 text-[#9a9aa2] hover:text-white" />}
                aria-label="Fechar modal de upload"
                onClick={() => setIsUploadModalOpen(false)}
              />
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-4">
              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isDraggingUpload) setIsDraggingUpload(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDraggingUpload(false);
                }}
                onDrop={handleUploadDrop}
                className={`border border-dashed rounded-2xl p-6 text-center transition-colors ${isDraggingUpload ? "border-[#3b82f6] bg-[#3b82f6]/10" : "border-[#26262a] hover:border-[#3b82f6]/50 bg-[#16161a]"}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  multiple
                  onChange={(e) => handleMultipleFilesSelect(e.target.files)}
                  className="hidden"
                  id="batch-video-upload"
                />
                <label
                  htmlFor="batch-video-upload"
                  className="cursor-pointer flex flex-col items-center gap-2 text-xs text-[#9a9aa2]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
                    <CloudUpload className="w-6 h-6" />
                  </div>
                  <span className="font-semibold text-sm text-[#f4f4f5]">
                    Clique para selecionar vídeos ou arraste pastas para cá
                  </span>
                  <span className="text-[11px] text-[#71717a]">
                    Upload simultâneo com retomada automática e streaming direto
                  </span>
                </label>

                {/* Enviar uma pasta inteira (com subpastas) */}
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  onChange={(e) => {
                    handleFolderSelect(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                  id="batch-folder-upload"
                  {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
                />
                <div className="mt-4 pt-4 border-t border-[#26262a] flex flex-col items-center gap-1.5">
                  <label
                    htmlFor="batch-folder-upload"
                    className={`cursor-pointer inline-flex items-center gap-2 h-9 px-4 rounded-xl border border-[#3b82f6]/30 bg-[#3b82f6]/10 text-[12.5px] font-semibold text-[#93c5fd] hover:bg-[#3b82f6]/20 transition-colors ${preparingFolder ? "pointer-events-none opacity-60" : ""}`}
                  >
                    {preparingFolder ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderUp className="w-4 h-4" />}
                    {preparingFolder ? "Criando as pastas..." : "Enviar uma pasta"}
                  </label>
                  <span className="text-[11px] text-[#71717a] max-w-md">
                    {canMove
                      ? `Envia todos os vídeos da pasta e das subpastas, recriando as pastas ${currentFolder ? "dentro da pasta aberta" : "na biblioteca"}. Para várias pastas de uma vez, selecione-as no computador e arraste todas para cá (ou clique de novo para somar outra pasta).`
                      : "Envia todos os vídeos da pasta e das subpastas. Para várias pastas de uma vez, arraste todas para cá (ou clique de novo para somar outra pasta)."}
                  </span>
                </div>
              </div>

              {/* Mensagens de Arquivos Rejeitados */}
              {rejectedFilesMessages.length > 0 && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs space-y-1">
                  {rejectedFilesMessages.map((msg, i) => (
                    <p key={i}>• {msg}</p>
                  ))}
                </div>
              )}

              {/* Fila de Upload */}
              {batchItems.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#f4f4f5]">
                    <span>Fila de Upload ({batchItems.length})</span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={isQueuePaused ? handleStartBatchQueue : handlePauseBatchQueue}
                        className="text-xs"
                      >
                        {isQueuePaused ? "Retomar fila" : "Pausar fila"}
                      </Button>
                    </div>
                  </div>

                  <div className="divide-y divide-[#26262a] border border-[#26262a] rounded-xl overflow-hidden bg-[#16161a] max-h-60 overflow-y-auto">
                    {batchItems.map((item) => (
                      <div key={item.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#f4f4f5] truncate">{item.title}</p>
                          <div className="flex items-center gap-2 text-[11px] text-[#71717a] mt-0.5">
                            <span>{formatFileSize(item.file.size)}</span>
                            <span>•</span>
                            <span className="text-blue-400 font-medium">{item.status}</span>
                            {item.progressPercent > 0 && <span>({item.progressPercent}%)</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {item.status === "FAILED" && (
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={<RotateCcw className="w-3.5 h-3.5 text-blue-400" />}
                              aria-label={`Tentar novamente ${item.title}`}
                              onClick={() => handleRetryBatchItem(item.id)}
                            />
                          )}
                          <IconButton
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 className="w-3.5 h-3.5 text-red-400" />}
                            aria-label={`Remover ${item.title}`}
                            onClick={() => handleRemoveBatchItem(item.id)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#26262a] flex items-center justify-end gap-2 bg-[#16161a]">
              <Button variant="ghost" size="md" onClick={() => setIsUploadModalOpen(false)}>
                Fechar
              </Button>
              {batchItems.length > 0 && (
                <Button variant="primary" size="md" onClick={handleStartBatchQueue}>
                  Iniciar uploads
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. Modal de Edição de Vídeo */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#121215] border border-[#26262a] w-full max-w-lg rounded-2xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#26262a]">
              <h3 className="text-sm font-bold text-[#f4f4f5]">Editar Vídeo</h3>
              <IconButton
                size="sm"
                variant="ghost"
                icon={<X className="w-4 h-4 text-[#9a9aa2]" />}
                aria-label="Fechar modal de edição"
                onClick={() => setEditingVideo(null)}
              />
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-[#f4f4f5] block mb-1">
                  Título do Vídeo
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full h-10 bg-[#16161a] border border-[#26262a] focus:border-[#3b82f6] text-xs text-[#f4f4f5] rounded-xl px-3 outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[#f4f4f5] block mb-1">
                  Descrição (opcional)
                </label>
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-[#16161a] border border-[#26262a] focus:border-[#3b82f6] text-xs text-[#f4f4f5] rounded-xl p-3 outline-none resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#26262a]">
              <Button variant="ghost" size="md" onClick={() => setEditingVideo(null)} disabled={isSavingEdit}>
                Cancelar
              </Button>
              <Button variant="primary" size="md" onClick={handleSaveEdit} disabled={isSavingEdit}>
                {isSavingEdit ? "Salvando..." : "Salvar alterações"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 8. Modal de Preview Player (por fora de tudo, com o vídeo inteiro na tela) */}
      {previewVideo && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-3 sm:p-6 bg-black/90 animate-in fade-in duration-200"
          onClick={() => setPreviewVideo(null)}
        >
          <div className="w-full max-w-[1000px] flex items-center justify-between gap-3" onClick={(e) => e.stopPropagation()}>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#f4f4f5] truncate">{previewVideo.title}</h3>
              <span className="text-[11px] text-[#9a9aa2] font-mono">
                {formatDuration(previewVideo.durationSeconds)} • {formatFileSize(previewVideo.fileSizeBytes)}
              </span>
            </div>
            <button
              type="button"
              aria-label="Fechar player"
              onClick={() => setPreviewVideo(null)}
              className="shrink-0 w-9 h-9 rounded-[8px] border border-white/10 bg-white/[0.06] flex items-center justify-center text-[#d4d4d8] hover:text-white hover:bg-white/[0.12]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className="w-full max-w-[1000px] h-[min(calc(100dvh-110px),760px)] rounded-[12px] border border-white/10 bg-black overflow-hidden flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {isLoadingPreview ? (
              <div className="flex flex-col items-center gap-2 text-xs text-[#9a9aa2]">
                <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
                <span>Carregando reprodução segura...</span>
              </div>
            ) : previewPlayback?.playbackUrl ? (
              <ProductVideoPlayer
                fill
                syncProgress={false}
                videoId={previewVideo.id}
                playbackUrl={previewPlayback.playbackUrl}
                title={previewVideo.title}
                directUrl={previewPlayback.directUrl}
              />
            ) : (
              <p className="text-xs text-red-400">Falha ao carregar stream do vídeo.</p>
            )}
          </div>
        </div>
      )}

      {/* 9. Confirmação de Exclusão Unitária */}
      <ConfirmDialog
        isOpen={Boolean(deletingVideo)}
        title="Excluir Vídeo da Biblioteca"
        description={
          deleteWarningInfo?.isBlockedActiveAccesses ? (
            <span className="text-red-400">
              {deleteWarningInfo.message ||
                `Este vídeo possui ${deleteWarningInfo.activeAccessCount} comprador(es) com acesso ativo. A exclusão é bloqueada para proteger o histórico comercial.`}
            </span>
          ) : deleteWarningInfo?.isAssigned ? (
            <span>
              Este vídeo está vinculado a <b>{deleteWarningInfo.assignedCount}</b> produto(s). Excluir o vídeo irá desvinculá-lo permanentemente dos produtos. Deseja prosseguir?
            </span>
          ) : (
            `Tem certeza que deseja excluir o vídeo "${deletingVideo?.title}"? O arquivo será removido definitivamente do storage.`
          )
        }
        confirmLabel={deleteWarningInfo?.isBlockedActiveAccesses ? "Entendido" : "Sim, excluir"}
        cancelLabel="Cancelar"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={() => {
          if (deleteWarningInfo?.isBlockedActiveAccesses) {
            setDeletingVideo(null);
            setDeleteWarningInfo(null);
          } else {
            handleConfirmDelete(Boolean(deleteWarningInfo?.isAssigned));
          }
        }}
        onClose={() => {
          setDeletingVideo(null);
          setDeleteWarningInfo(null);
        }}
      />

      {/* 10. Confirmação de Exclusão em Massa */}
      <ConfirmDialog
        isOpen={isBulkDeleteModalOpen}
        title="Exclusão em Massa de Vídeos"
        description={`Tem certeza que deseja excluir os ${selectedVideoIds.size} vídeos selecionados? Esta ação não pode ser desfeita.`}
        confirmLabel="Sim, excluir selecionados"
        cancelLabel="Cancelar"
        variant="danger"
        isLoading={isBulkDeleting}
        onConfirm={handleConfirmBulkDelete}
        onClose={() => setIsBulkDeleteModalOpen(false)}
      />

      {/* 11. Modal de Deep Link */}
      {deepLinkModalVideo && (
        <GenerateDeepLinkModal
          isOpen={Boolean(deepLinkModalVideo)}
          onClose={() => setDeepLinkModalVideo(null)}
          video={deepLinkModalVideo}
        />
      )}

      {/* 12. Modal de Upgrade de Plano */}
      {isVideoPlanModalOpen && (
        <VideoPlanUpgradeModal
          isOpen={isVideoPlanModalOpen}
          onClose={() => setIsVideoPlanModalOpen(false)}
          currentPlanName={usage.planName || undefined}
          onSuccess={() => {
            refreshData();
            setIsVideoPlanModalOpen(false);
          }}
        />
      )}
      </BodyPortal>

      {/* 13. Toast de Notificações */}
      {toast && (
        <Toast
          type={toast.type}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

// Re-export com o nome alternativo solicitado para retrocompatibilidade
export { VideoLibraryClientV2 as VideosClientV2 };
