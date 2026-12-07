import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FolderOpen, X, Check, Download } from 'lucide-react';
import { ExtractedLink, FolderChildItem } from '../types';
import { formatBytes, getKindLabel } from '../utils/format';

interface FolderModalProps {
  folder: ExtractedLink | null;
  onClose: () => void;
  onDownloadChildren: (children: FolderChildItem[]) => void;
}

export function FolderModal({ folder, onClose, onDownloadChildren }: FolderModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (folder?.folderChildren) {
      setSelectedIds(new Set(folder.folderChildren.map((c) => c.driveId)));
    }
  }, [folder]);

  if (!folder) return null;
  const children = folder.folderChildren || [];

  const toggleAll = () => {
    if (selectedIds.size === children.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(children.map((c) => c.driveId)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97 }}
          className="w-full max-w-2xl rounded-2xl border border-white/[0.09] bg-[#111113] shadow-2xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <FolderOpen className="w-4 h-4 text-indigo-400" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-zinc-100 truncate">
                  {folder.fileName || 'Isi Folder Google Drive'}
                </h3>
                <p className="text-xs text-zinc-400">{children.length} file ditemukan dalam folder</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-white/[0.06]">
            {children.length === 0 ? (
              <div className="py-12 text-center text-sm text-zinc-500">
                {folder.accessMessage || 'Folder kosong atau memerlukan akses Google OAuth.'}
              </div>
            ) : (
              children.map((child) => {
                const checked = selectedIds.has(child.driveId);
                return (
                  <label
                    key={child.driveId}
                    className="flex items-center gap-3 px-5 py-3 hover:bg-white/[0.03] cursor-pointer transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleOne(child.driveId)}
                      className="rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500/40"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-zinc-200 truncate">{child.path || child.name}</p>
                      <p className="text-xs text-zinc-500">
                        {getKindLabel(child.kind)} · {formatBytes(child.size)}
                      </p>
                    </div>
                    {checked && <Check className="w-4 h-4 text-indigo-400 shrink-0" />}
                  </label>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between px-5 py-3.5 border-t border-white/[0.08] bg-[#0d0d0f]">
            <button
              onClick={toggleAll}
              disabled={children.length === 0}
              className="text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
            >
              {selectedIds.size === children.length ? 'Batal Pilih Semua' : 'Pilih Semua'}
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:bg-white/[0.06]"
              >
                Tutup
              </button>
              <button
                disabled={selectedIds.size === 0}
                onClick={() => {
                  const chosen = children.filter((c) => selectedIds.has(c.driveId));
                  onDownloadChildren(chosen);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-40 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh {selectedIds.size} File
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
