// Operator uploads and video results already use the account ID as their media namespace.
// Project tools work within that library, including before the first story is saved.
export function operatorAssets(library, ownerId) {
  function resolveAsset(id) {
    const asset = library.resolveAsset(id);
    return asset?.projectId === ownerId ? { ...asset, projectId: null } : null;
  }
  function requireAsset(id) {
    if (!resolveAsset(id)) throw Object.assign(Error('ASSET_NOT_FOUND'), { code: 'ASSET_NOT_FOUND', status: 404 });
  }
  return {
    resolveAsset,
    async inspectAsset(id) { requireAsset(id); await library.inspectAsset(id); return resolveAsset(id); },
    readAsset(id) { requireAsset(id); return library.readAsset(id); },
    localPath(id) { requireAsset(id); return library.localPath(id); },
    pinMaster(id) { requireAsset(id); return library.pinMaster(id, ownerId); },
    addAsset(bytes, name, options) { return library.addAsset(bytes, name, { ...options, projectId: ownerId }); },
  };
}
