import { requireAuthor } from '@/lib/notes/session';
import Link from 'next/link';
import { ArrowUpRight, FileText, Folder, Plus } from 'lucide-react';
import {
  editHref,
  GithubNotesError,
  getPublishState,
  listDocuments,
  listWorkingFolders,
  publicHref,
  type DocEntry,
} from '@/lib/github/notes';
import { DeleteFolderButton } from './Editor';

const categoryNames: Record<string, string> = {
  daily: '日常',
  frontend: '前端',
  backend: '后端',
  solidity: 'Solidity',
};

const categoryOrder = ['daily', 'frontend', 'backend', 'solidity'];

function categoryLabel(category: string) {
  if (category.endsWith('.mdx')) return '首页';
  return categoryNames[category] ?? category;
}

function parentFolderOf(docPath: string) {
  const slash = docPath.lastIndexOf('/');
  return slash === -1 ? '' : docPath.slice(0, slash);
}

function renderDocumentRow(document: DocEntry) {
  return (
    <li key={document.path}>
      <div className="notes-row grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:gap-4 sm:px-6">
        <FileText size={18} className="notes-muted" aria-hidden="true" />
        <Link href={editHref(document.path)} className="min-w-0">
          <span className="block break-words font-medium">{document.title}</span>
          <span className="notes-muted block break-all font-mono text-xs">{document.path}</span>
        </Link>
        <Link href={publicHref(document.path)} className="notes-link notes-muted inline-flex min-h-10 items-center gap-1 text-sm">
          查看 <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; folder?: string }>;
}) {
  await requireAuthor();
  const { status, folder: deletedFolder } = await searchParams;
  let documents: DocEntry[] = [];
  let folders: string[] = [];
  let publish = { pending: false, ahead: 0, diverged: false };
  let loadError = '';

  try {
    [documents, folders, publish] = await Promise.all([
      listDocuments(),
      listWorkingFolders(),
      getPublishState(),
    ]);
  } catch (error) {
    loadError = error instanceof GithubNotesError ? error.message : '无法读取仓库笔记。';
  }

  const groups = new Map<string, DocEntry[]>();
  for (const document of documents) {
    const items = groups.get(document.category) ?? [];
    items.push(document);
    groups.set(document.category, items);
  }
  for (const folder of folders) {
    const topCategory = folder.split('/')[0];
    if (!groups.has(topCategory)) {
      groups.set(topCategory, []);
    }
  }

  const categories = [...groups.keys()].sort((left, right) => {
    const leftIndex = categoryOrder.indexOf(left);
    const rightIndex = categoryOrder.indexOf(right);
    if (leftIndex === -1 && rightIndex === -1) return left.localeCompare(right, 'zh');
    if (leftIndex === -1) return 1;
    if (rightIndex === -1) return -1;
    return leftIndex - rightIndex;
  });

  const folderSet = new Set(folders);

  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid gap-2">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">笔记</h1>
          {publish.pending && <p className="notes-muted text-sm">草稿里有 {publish.ahead} 次未发布的保存。</p>}
        </div>
        <Link href="/admin/notes/new" className="notes-button notes-button-primary">
          <Plus size={17} aria-hidden="true" /> 新建笔记
        </Link>
      </header>
      {publish.diverged && <p role="status" className="notes-notice notes-error">草稿和 main 已分叉，发布可能因为冲突而停下来。</p>}
      {status === 'published' && <p role="status" className="notes-notice">已提交到 main，等本次部署完成后上线。</p>}
      {status === 'deleted' && <p role="status" className="notes-notice">已从草稿删除。点「发布到网站」后才会从线上移除。</p>}
      {status === 'folder-deleted' && (
        <p role="status" className="notes-notice">
          已从草稿删除目录{deletedFolder ? ` ${deletedFolder} ` : ''}及其全部笔记。点「发布到网站」后才会从线上移除。
        </p>
      )}
      {loadError && <p role="alert" className="notes-notice notes-error">{loadError}</p>}
      {!loadError && categories.length === 0 && (
        <p className="notes-panel notes-muted flex min-h-48 items-center justify-center gap-2 p-8">
          <FileText size={18} aria-hidden="true" /> 还没有笔记
        </p>
      )}
      {categories.map((category) => {
        const categoryDocs = groups.get(category) ?? [];
        const isDeletableCategory = !category.endsWith('.mdx') && folderSet.has(category);
        const directDocs = categoryDocs.filter((doc) => {
          const dir = parentFolderOf(doc.path);
          return dir === '' || dir === category;
        });

        const subFolderMap = new Map<string, DocEntry[]>();
        for (const folder of folders) {
          if (folder.startsWith(`${category}/`)) {
            subFolderMap.set(folder, []);
          }
        }
        for (const doc of categoryDocs) {
          const dir = parentFolderOf(doc.path);
          if (dir && dir !== category) {
            const list = subFolderMap.get(dir) ?? [];
            list.push(doc);
            subFolderMap.set(dir, list);
          }
        }
        const subFolders = [...subFolderMap.keys()].sort((a, b) => a.localeCompare(b, 'zh'));

        return (
          <section key={category} className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="text-lg font-semibold">{categoryLabel(category)}</h2>
                {isDeletableCategory && (
                  <span className="notes-muted font-mono text-xs">
                    {category} · {categoryDocs.length} 篇
                  </span>
                )}
              </div>
              {isDeletableCategory && (
                <DeleteFolderButton
                  folder={category}
                  label="删除整个分类"
                  count={categoryDocs.length}
                />
              )}
            </div>

            <div className="notes-panel overflow-hidden">
              {directDocs.length > 0 && (
                <ul className="divide-y divide-[var(--notes-line)]">
                  {directDocs.map(renderDocumentRow)}
                </ul>
              )}

              {subFolders.map((subfolder) => {
                const subDocs = subFolderMap.get(subfolder) ?? [];
                return (
                  <div key={subfolder} className="border-t border-[var(--notes-line)] first:border-t-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--notes-hover)]/45 px-4 py-2.5 sm:px-6">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Folder size={15} className="notes-muted" aria-hidden="true" />
                        <span className="font-mono text-xs sm:text-sm">{subfolder}</span>
                        <span className="notes-muted text-xs">{subDocs.length} 篇</span>
                      </div>
                      <DeleteFolderButton
                        folder={subfolder}
                        label="删除目录"
                        count={subDocs.length}
                      />
                    </div>
                    {subDocs.length > 0 ? (
                      <ul className="divide-y divide-[var(--notes-line)] border-t border-[var(--notes-line)]">
                        {subDocs.map(renderDocumentRow)}
                      </ul>
                    ) : (
                      <p className="notes-muted border-t border-[var(--notes-line)] px-4 py-3 text-xs sm:px-6">
                        该目录下暂无笔记文件（仅剩余目录配置）
                      </p>
                    )}
                  </div>
                );
              })}

              {directDocs.length === 0 && subFolders.length === 0 && (
                <p className="notes-muted px-4 py-4 text-sm sm:px-6">
                  该分类下暂无笔记文件（仅剩余目录配置）
                </p>
              )}
            </div>
          </section>
        );
      })}
    </section>
  );
}
