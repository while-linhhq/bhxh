import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { fetchPublicSettings } from '@/features/settings/services/settings-api';

export function usePublicAppTitle() {
  const { data } = useQuery({
    queryKey: ['settings', 'public'],
    queryFn: fetchPublicSettings,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (data?.appTitle) {
      document.title = data.appTitle;
    }
  }, [data?.appTitle]);

  return data?.appTitle;
}
