import { useEffect, useRef, useState } from 'react';
import { getJob } from './api';
import type { Job } from './types';

interface PollingState {
  job: Job | null;
  loading: boolean;
  error: string | null;
}

/**
 * Polls GET /jobs/{id} every 2s until the job reaches a terminal status
 * (succeeded or failed). Pass null jobId to disable.
 */
export function usePolling(jobId: string | null, onTerminal?: (job: Job) => void): PollingState {
  const [state, setState] = useState<PollingState>({ job: null, loading: !!jobId, error: null });
  const cancelRef = useRef<boolean>(false);
  const callbackRef = useRef(onTerminal);
  callbackRef.current = onTerminal;

  useEffect(() => {
    cancelRef.current = false;
    if (!jobId) {
      setState({ job: null, loading: false, error: null });
      return;
    }

    setState({ job: null, loading: true, error: null });

    const tick = async () => {
      if (cancelRef.current) return;
      try {
        const job = await getJob(jobId);
        if (cancelRef.current) return;
        setState({ job, loading: job.status !== 'succeeded' && job.status !== 'failed', error: null });
        if (job.status === 'succeeded' || job.status === 'failed') {
          callbackRef.current?.(job);
          return;
        }
      } catch (e) {
        if (cancelRef.current) return;
        const msg = e instanceof Error ? e.message : 'Polling failed';
        setState((s) => ({ ...s, error: msg }));
      }
      if (!cancelRef.current) {
        window.setTimeout(tick, 2000);
      }
    };

    void tick();

    return () => {
      cancelRef.current = true;
    };
  }, [jobId]);

  return state;
}
