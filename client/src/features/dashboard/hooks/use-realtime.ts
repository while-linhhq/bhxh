import { useEffect } from 'react';
import { connectSocket, getSocket, joinRoom, disconnectSocket } from '@/services/socket';
import { useDashboardStore } from '../store/dashboard-store';

export function useRealtime() {
  const { addCheckin, addStrangerAlert } = useDashboardStore();

  useEffect(() => {
    connectSocket();
    const socket = getSocket();
    joinRoom('attendance_room');
    joinRoom('security_room');

    socket.on('checkin', addCheckin);
    socket.on('stranger_detected', addStrangerAlert);

    return () => {
      socket.off('checkin', addCheckin);
      socket.off('stranger_detected', addStrangerAlert);
      disconnectSocket();
    };
  }, [addCheckin, addStrangerAlert]);
}
