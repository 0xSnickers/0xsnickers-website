import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/github/notes.ts', import.meta.url), 'utf8')
  .replace("from 'yaml'", `from '${import.meta.resolve('yaml')}'`);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const {
  assertFolderPath,
  deleteFolder,
  documentFolders,
  listDocumentFolders,
  publishDocuments,
  removePageFromMetaJson,
} = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

const directory = (name) => ({ type: 'tree', path: `content/docs/${name}` });

function mockRepository(t, { main, draft, truncated = false }) {
  const previous = process.env.PROJECT_GITHUB_TOKEN;
  process.env.PROJECT_GITHUB_TOKEN = 'test-only-token';
  t.after(() => {
    if (previous === undefined) delete process.env.PROJECT_GITHUB_TOKEN;
    else process.env.PROJECT_GITHUB_TOKEN = previous;
  });
  const requested = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.cache, 'no-store');
    requested.push(new URL(url).pathname);
    if (url.endsWith('/git/ref/heads/notes-draft')) {
      return draft ? Response.json({ object: { sha: 'draft-commit' } }) : new Response(null, { status: 404 });
    }
    if (url.endsWith('/git/trees/main?recursive=1')) return Response.json({ tree: main, truncated });
    if (url.endsWith('/git/trees/draft-commit?recursive=1')) return Response.json({ tree: draft });
    throw new Error(`Unexpected GitHub request: ${url}`);
  });
  return requested;
}

test('includes nested category directories and excludes files and unrelated folders', () => {
  assert.deepEqual(documentFolders([
    directory('backend/db'), directory('backend'), directory('backend/db'),
    { type: 'tree', path: 'content/docs' },
    { type: 'tree', path: 'public/images/docs' },
    { type: 'blob', path: 'content/docs/backend/db/meta.json' },
  ]), ['backend', 'backend/db']);
});

test('a stale draft cannot hide main-only categories; draft-only empty categories are included', async (t) => {
  const requested = mockRepository(t, {
    main: [directory('backend'), directory('backend/db')],
    draft: [directory('backend'), directory('backend/future-category'),
      { type: 'blob', path: 'content/docs/backend/future-category/meta.json' }],
  });
  assert.deepEqual(await listDocumentFolders(), ['backend', 'backend/db', 'backend/future-category']);
  assert.equal(requested.length, 3, 'category lookup must not download every article');
});

test('lists categories from main when no draft branch exists', async (t) => {
  const requested = mockRepository(t, { main: [directory('backend/db')] });
  assert.deepEqual(await listDocumentFolders(), ['backend/db']);
  assert.equal(requested.length, 2);
});

test('rejects incomplete trees instead of silently showing a partial category list', async (t) => {
  mockRepository(t, { main: [directory('backend')], truncated: true });
  await assert.rejects(listDocumentFolders(), /仓库文件太多/);
});

test('deletes notes-draft branch after publishing pending drafts to main', async (t) => {
  const previous = process.env.PROJECT_GITHUB_TOKEN;
  process.env.PROJECT_GITHUB_TOKEN = 'test-only-token';
  t.after(() => {
    if (previous === undefined) delete process.env.PROJECT_GITHUB_TOKEN;
    else process.env.PROJECT_GITHUB_TOKEN = previous;
  });

  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const pathname = new URL(url).pathname;
    calls.push(`${method} ${pathname}`);
    if (method === 'GET' && pathname.endsWith('/git/ref/heads/notes-draft')) {
      return Response.json({ object: { sha: 'draft-sha' } });
    }
    if (method === 'GET' && pathname.endsWith('/compare/main...notes-draft')) {
      return Response.json({ ahead_by: 2, behind_by: 0, status: 'ahead' });
    }
    if (method === 'POST' && pathname.endsWith('/merges')) {
      return Response.json({ sha: 'merged-main-sha' }, { status: 201 });
    }
    if (method === 'DELETE' && pathname.endsWith('/git/refs/heads/notes-draft')) {
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected GitHub request: ${method} ${url}`);
  });

  assert.equal(await publishDocuments(), true);
  assert.deepEqual(calls, [
    'GET /repos/0xSnickers/0xsnickers-website/git/ref/heads/notes-draft',
    'GET /repos/0xSnickers/0xsnickers-website/compare/main...notes-draft',
    'POST /repos/0xSnickers/0xsnickers-website/merges',
    'DELETE /repos/0xSnickers/0xsnickers-website/git/refs/heads/notes-draft',
  ]);
});

test('validates folder paths and updates parent meta.json pages cleanly', () => {
  assert.equal(assertFolderPath('/backend/db/'), 'backend/db');
  assert.throws(() => assertFolderPath(''), /分类目录路径无效/);
  assert.throws(() => assertFolderPath('daily/index.mdx'), /分类目录路径无效/);
  assert.throws(() => assertFolderPath('../secret'), /分类目录路径无效/);

  const updated = removePageFromMetaJson(
    JSON.stringify({ title: 'Logbook', pages: ['daily', 'frontend', 'backend'] }),
    'daily',
  );
  assert.deepEqual(JSON.parse(updated), { title: 'Logbook', pages: ['frontend', 'backend'] });
  assert.equal(removePageFromMetaJson(JSON.stringify({ pages: ['index', '...'] }), 'db'), null);
});

test('deletes an entire folder and updates parent meta.json in a single draft commit', async (t) => {
  const previous = process.env.PROJECT_GITHUB_TOKEN;
  process.env.PROJECT_GITHUB_TOKEN = 'test-only-token';
  t.after(() => {
    if (previous === undefined) delete process.env.PROJECT_GITHUB_TOKEN;
    else process.env.PROJECT_GITHUB_TOKEN = previous;
  });

  let createdTreeBody = null;
  let createdCommitBody = null;
  let updatedRefBody = null;
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const parsedUrl = new URL(url);
    const pathname = parsedUrl.pathname;

    if (method === 'GET' && pathname.endsWith('/git/ref/heads/notes-draft')) {
      return Response.json({ object: { sha: 'draft-head-sha' } });
    }
    if (method === 'GET' && pathname.endsWith('/git/commits/draft-head-sha')) {
      return Response.json({ tree: { sha: 'base-tree-sha' } });
    }
    if (method === 'GET' && pathname.endsWith('/git/trees/notes-draft') && parsedUrl.search === '?recursive=1') {
      return Response.json({
        tree: [
          { type: 'blob', mode: '100644', path: 'content/docs/frontend/meta.json' },
          { type: 'blob', mode: '100644', path: 'content/docs/frontend/vue/index.mdx' },
          { type: 'blob', mode: '100644', path: 'content/docs/frontend/vue/pinia.mdx' },
          { type: 'blob', mode: '100644', path: 'content/docs/frontend/vue/meta.json' },
          { type: 'blob', mode: '100644', path: 'content/docs/frontend/reactjs/memo.mdx' },
        ],
      });
    }
    if (method === 'GET' && pathname.endsWith('/contents/content/docs/frontend/meta.json')) {
      const content = Buffer.from(JSON.stringify({ title: 'Frontend', pages: ['index', 'reactjs', 'vue'] })).toString('base64');
      return Response.json({ sha: 'meta-sha', content });
    }
    if (method === 'POST' && pathname.endsWith('/git/trees')) {
      createdTreeBody = JSON.parse(options.body);
      return Response.json({ sha: 'new-tree-sha' }, { status: 201 });
    }
    if (method === 'POST' && pathname.endsWith('/git/commits')) {
      createdCommitBody = JSON.parse(options.body);
      return Response.json({ sha: 'new-commit-sha' }, { status: 201 });
    }
    if (method === 'PATCH' && pathname.endsWith('/git/refs/heads/notes-draft')) {
      updatedRefBody = JSON.parse(options.body);
      return Response.json({ object: { sha: 'new-commit-sha' } });
    }
    throw new Error(`Unexpected GitHub request: ${method} ${url}`);
  });

  const result = await deleteFolder('frontend/vue');
  assert.deepEqual(result, { folder: 'frontend/vue', deletedCount: 3 });
  assert.equal(createdTreeBody.base_tree, 'base-tree-sha');
  assert.deepEqual(
    createdTreeBody.tree.filter((entry) => entry.sha === null).map((entry) => entry.path),
    [
      'content/docs/frontend/vue/index.mdx',
      'content/docs/frontend/vue/pinia.mdx',
      'content/docs/frontend/vue/meta.json',
    ],
  );
  const metaPatch = createdTreeBody.tree.find((entry) => entry.path === 'content/docs/frontend/meta.json');
  assert.ok(metaPatch);
  assert.deepEqual(JSON.parse(metaPatch.content), { title: 'Frontend', pages: ['index', 'reactjs'] });
  assert.deepEqual(createdCommitBody, {
    message: '删除分类目录：frontend/vue',
    tree: 'new-tree-sha',
    parents: ['draft-head-sha'],
  });
  assert.deepEqual(updatedRefBody, { sha: 'new-commit-sha' });
});
