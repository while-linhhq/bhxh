import { useEffect } from 'react';
import { connectSocket, getSocket, joinDashboardRooms } from '@/services/socket';
import { useDashboardStore } from '../store/dashboard-store';

/** WebSocket: check-in + stranger alerts only (camera stats use SSE). */
export function useRealtime() {
  const { addCheckin, addStrangerAlert } = useDashboardStore();

  useEffect(() => {
    if (!localStorage.getItem('access_token')) return undefined;

    const socket = getSocket();

    const onConnect = () => {
      joinDashboardRooms();
    };

    socket.on('connect', onConnect);
    socket.on('checkin', addCheckin);
    socket.on('stranger_detected', addStrangerAlert);

    connectSocket();
    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('checkin', addCheckin);
      socket.off('stranger_detected', addStrangerAlert);
    };
  }, [addCheckin, addStrangerAlert]);
}
