import React from 'react';
import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../services/ui/client';
import { useAuth } from '../../../auth/AuthProvider';

// Dashboard summary mirrors Flutter home/dashboard data flow.
export function DashboardScreen() {
  const { session } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-summary', session?.role],
    queryFn: async () => {
      const res = await api.get('/dashboard/summary');
      return res.data;
    },
    enabled: !!session?.token,
  });

  if (isLoading) return <Text>Loading...</Text>;

  return (
    <View style={{ flex: 1, padding: 16 }}>
      <Text style={{ fontSize: 18, fontWeight: '600' }}>
        Dashboard ({session?.role})
      </Text>
      <Text style={{ marginTop: 12 }}>{JSON.stringify(data)}</Text>
    </View>
  );
}
