/** @param {import('@sigport/core').Sigport} sigport */
export function sigportStore(sigport) {
  return {
    /** @param {(value: import('@sigport/core').SigportState) => void} run */
    subscribe(run) {
      run(sigport.getState());
      return sigport.subscribe(run);
    },
  };
}
