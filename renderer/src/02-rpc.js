  // ---------------------------------------------------------------------------
  // Bidirectional CDP RPC
  // ---------------------------------------------------------------------------
  globalThis.__aglgResolve = (id, result, errorMessage) => {
    const entry = state.pendingRpc.get(id);
    if (!entry) return;
    state.pendingRpc.delete(id);
    clearTimeout(entry.timer);
    if (errorMessage) entry.reject(new Error(errorMessage));
    else entry.resolve(result);
  };

  function callHost(method, params = {}) {
    if (state.disposed) return Promise.reject(new Error('Disposed'));
    if (typeof globalThis.__aglgSend !== 'function') {
      return Promise.reject(new Error('CDP bridge unavailable'));
    }
    const id = ++state.rpcSeq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        state.pendingRpc.delete(id);
        reject(new Error(`RPC timeout: ${method}`));
      }, 15_000);
      state.pendingRpc.set(id, { resolve, reject, timer });
      try {
        globalThis.__aglgSend(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        state.pendingRpc.delete(id);
        reject(err);
      }
    });
  }

