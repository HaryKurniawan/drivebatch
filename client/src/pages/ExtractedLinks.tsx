import { useMemo, useState } from 'react';
import {
  Search,
  ShieldCheck,
  Trash2,
  RotateCw,
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  Filter,
} from 'lucide-react';
import {
  AccessStatus,
  DownloadItemState,
  DriveLinkKind,
  ExtractedLink,
  FolderChildItem,
} from '../types';
import { formatBytes, getKindLabel } from '../utils/format';
import { AccessBadge, DownloadStatusBadge } from '../components/StatusBadge';
import { FolderModal } from '../components/FolderModal';

interface ExtractedLinksProps {
  links: ExtractedLink[];
  selectedIds: Set<string>;
  downloadItemsById: Map<string, DownloadItemState>;
  isValidating: boolean;
  onToggleSelect: (id: string) => void;
  onSelectAll: (ids: string[]) => void;
  onRemoveLinks: (ids: string[]) => void;
  onValidateLinks: (targetLinks?: ExtractedLink[]) => void;
  onStartDownloadSelected: () => void;
  onDownloadFolderChildren: (children: FolderChildItem[]) => void;
}

export function ExtractedLinks({
  links,
  selectedIds,
  downloadItemsById,
  isValidating,
  onToggleSelect,
  onSelectAll,
  onRemoveLinks,
  onValidateLinks,
  onStartDownloadSelected,
  onDownloadFolderChildren,
}: ExtractedLinksProps) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | DriveLinkKind>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AccessStatus>('all');
  const [inspectFolder, setInspectFolder] = useState<ExtractedLink | null>(null);

  const filteredLinks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return links.filter((link) => {
      if (kindFilter !== 'all' && link.kind !== kindFilter) return false;
      if (statusFilter !== 'all' && link.accessStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        (link.fileName || '').toLowerCase().includes(q) ||
        link.url.toLowerCase().includes(q) ||
        link.driveId.toLowerCase().includes(q)
      );
    });
  }, [links, search, kindFilter, statusFilter]);

  const allFilteredSelected =
    filteredLinks.length > 0 && filteredLinks.every((l) => selectedIds.has(l.id));

  const failedLinks = useMemo(
    () =>
      links.filter((l) => {
        const dl = downloadItemsById.get(l.id);
        return (
          dl?.status === 'failed' ||
          l.accessStatus === 'requires_auth' ||
          l.accessStatus === 'invalid'
        );
      }),
    [links, downloadItemsById]
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama file atau URL..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500/50"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-zinc-500" />
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as any)}
              className="px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-300 focus:outline-none"
            >
              <option value="all">Semua Tipe</option>
              <option value="drive_file">Drive File</option>
              <option value="drive_folder">Folder</option>
              <option value="google_doc">Google Docs</option>
              <option value="google_sheet">Google Sheets</option>
              <option value="google_slide">Google Slides</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-2.5 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-300 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="accessible">Dapat Diakses</option>
              <option value="requires_auth">Perlu Login</option>
              <option value="access_denied">Akses Ditolak</option>
              <option value="not_found">Tidak Ditemukan</option>
              <option value="unknown">Belum Dicek</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onValidateLinks()}
            disabled={links.length === 0 || isValidating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#09090B] hover:bg-white/[0.05] text-xs text-zinc-200 disabled:opacity-40 transition-colors"
          >
            {isValidating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-zinc-400" />
            )}
            <span>Cek Akses</span>
          </button>

          {failedLinks.length > 0 && (
            <button
              onClick={() => onValidateLinks(failedLinks)}
              disabled={isValidating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/20 bg-amber-500/10 hover:bg-amber-500/20 text-xs text-amber-300 transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Retry Failed ({failedLinks.length})</span>
            </button>
          )}

          {selectedIds.size > 0 && (
            <button
              onClick={() => onRemoveLinks(Array.from(selectedIds))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-300 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus ({selectedIds.size})</span>
            </button>
          )}

          <button
            onClick={onStartDownloadSelected}
            disabled={selectedIds.size === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white text-xs font-medium disabled:opacity-40 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Selected ({selectedIds.size})</span>
          </button>
        </div>
      </div>

      {/* Interactive Table */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#0d0d0f] text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={() => {
                      if (allFilteredSelected) {
                        onSelectAll([]);
                      } else {
                        onSelectAll(filteredLinks.map((l) => l.id));
                      }
                    }}
                    className="rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500/40"
                    aria-label="Pilih semua"
                  />
                </th>
                <th className="py-3 px-4">File Name</th>
                <th className="py-3 px-4">Google Drive URL</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Size</th>
                <th className="py-3 px-4">Access Status</th>
                <th className="py-3 px-4">Download</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-xs">
              {filteredLinks.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center text-zinc-500">
                    {links.length === 0
                      ? 'Belum ada tautan yang diekstrak. Unggah dan scan PDF terlebih dahulu.'
                      : 'Tidak ada tautan yang cocok dengan filter pencarian.'}
                  </td>
                </tr>
              ) : (
                filteredLinks.map((link) => {
                  const checked = selectedIds.has(link.id);
                  const dlItem = downloadItemsById.get(link.id);

                  return (
                    <tr
                      key={link.id}
                      className={`hover:bg-white/[0.025] transition-colors ${
                        checked ? 'bg-indigo-500/[0.03]' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleSelect(link.id)}
                          className="rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500/40"
                        />
                      </td>
                      <td className="py-3 px-4 max-w-[220px]">
                        <div className="font-medium text-zinc-200 truncate">
                          {link.fileName || `Drive_${link.driveId.slice(0, 12)}`}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5 font-mono">
                          Hal: {link.pages.join(', ')}
                          {link.folderChildren && ` · ${link.folderChildren.length} item`}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-[260px]">
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-indigo-300 font-mono truncate max-w-full"
                          title={link.url}
                        >
                          <span className="truncate">{link.url}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-zinc-300">
                        {getKindLabel(link.kind)}
                        {link.exportFormat && (
                          <span className="ml-1.5 text-[10px] uppercase px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400 font-mono">
                            {link.exportFormat}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-zinc-400">
                        {formatBytes(link.fileSize)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <AccessBadge status={link.accessStatus} message={link.accessMessage} />
                          {link.accessMessage && link.accessStatus !== 'accessible' && (
                            <span className="text-[11px] text-zinc-500 max-w-[210px] truncate" title={link.accessMessage}>
                              {link.accessMessage}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <DownloadStatusBadge status={dlItem?.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {link.kind === 'drive_folder' && (
                            <button
                              onClick={() => setInspectFolder(link)}
                              className="p-1.5 rounded-lg text-indigo-400 hover:bg-indigo-500/10"
                              title="Lihat isi folder"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => onRemoveLinks([link.id])}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                            title="Hapus tautan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <FolderModal
        folder={inspectFolder}
        onClose={() => setInspectFolder(null)}
        onDownloadChildren={onDownloadFolderChildren}
      />
    </div>
  );
}
