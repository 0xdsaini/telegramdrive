import {
  addFile,
  createEmptyFileStructure,
  createFolder,
  findFolderByPath,
  mergeFileStructures,
  sortFolderChildren,
} from './fileStructureUtils';

describe('sortFolderChildren', () => {
  it('sorts files and subfolders in the current folder only', () => {
    let tree = createEmptyFileStructure();
    tree = createFolder(tree, '/', 'zebra');
    tree = createFolder(tree, '/', 'alpha');
    tree = addFile(tree, '/', '10.txt', 1);
    tree = addFile(tree, '/', '2.txt', 2);
    tree = addFile(tree, '/', '1.txt', 3);

    sortFolderChildren(tree, '/');

    const root = findFolderByPath(tree, '/');
    expect(root.subfolders.map((f) => f.name)).toEqual(['alpha', 'zebra']);
    expect(root.files.map((f) => f.filename)).toEqual(['1.txt', '2.txt', '10.txt']);
  });
});

describe('mergeFileStructures file order', () => {
  it('keeps local files array order when merging', () => {
    let local = createEmptyFileStructure();
    local = addFile(local, '/', 'c.txt', 3);
    local = addFile(local, '/', 'a.txt', 1);
    local = addFile(local, '/', 'b.txt', 2);
    sortFolderChildren(local, '/');

    let remote = createEmptyFileStructure();
    remote = addFile(remote, '/', 'a.txt', 1);
    remote = addFile(remote, '/', 'b.txt', 2);
    remote = addFile(remote, '/', 'c.txt', 3);

    const merged = mergeFileStructures(remote, local);
    expect(merged.files.map((f) => f.filename)).toEqual(['a.txt', 'b.txt', 'c.txt']);
  });
});