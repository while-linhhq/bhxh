import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { connectSocket, getSocket } from '@/services/socket';

/** Invalidate live presence when AI records enter/exit/identity on a visit. */
export function useLivePresenceRealtime(): void {
  const qc = useQueryClient();

  useEffect(() => {
    const socket = getSocket();

    const onPresence = () => {
      void qc.invalidateQueries({ queryKey: ['trace-live'] });
    };

    const onConnect = () => {
      onPresence();
    };

    socket.on('presence_changed', onPresence);
    socket.on('connect', onConnect);
    connectSocket();

    return () => {
      socket.off('presence_changed', onPresence);
      socket.off('connect', onConnect);
    };
  }, [qc]);
}
