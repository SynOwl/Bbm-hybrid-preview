(function (root) {
  'use strict';
  function resetRoundRendererState(state, shuffle) {
    if (!state || !state.item || typeof shuffle !== 'function') throw new TypeError('State soal dan fungsi shuffle wajib tersedia');
    const item = state.item;
    // Clear transient renderer state only; preserve hint ladder and learning history.
    state.locked = false;
    state.pick = null;
    state.lastOk = null;
    state.seq = [];
    state.bankUsed = [];
    state.pairs = {};
    state.selL = null;
    state.elim = Array.isArray(state.elim) ? state.elim.filter((option) => option !== item.correct) : [];
    if (item.type === 'p' || item.type === 'i') state.order = shuffle(item.opts);
    if (item.type === 'u') state.bank = shuffle(item.order);
    if (item.type === 'm') {
      state.mleft = shuffle(item.pairs.map((pair) => pair[0]));
      state.mright = shuffle(item.pairs.map((pair) => pair[1]));
    }
    return state;
  }
  root.BBM_resetRoundRendererState = resetRoundRendererState;
})(window);
