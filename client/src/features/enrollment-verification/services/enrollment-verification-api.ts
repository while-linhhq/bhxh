import axios from 'axios';

import { http } from '@/services/httpClient';

import type { EnrollmentVerificationResponse } from '../types/enrollment-verification.types';

export async function runEnrollmentVerification(
  employeeId: string,
  files: FileList,
): Promise<EnrollmentVerificationResponse> {
  const form = new FormData();
  for (const file of Array.from(files)) {
    form.append('files', file);
  }
  try {
    const { data } = await http.post<{ success: boolean; data: EnrollmentVerificationResponse }>(
      `/api/employees/${employeeId}/verify-enrollment`,
      form,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120_000,
      },
    );
    return data.data;
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.data?.error?.message) {
      throw new Error(String(e.response.data.error.message));
    }
    if (axios.isAxiosError(e) && e.response?.data?.detail) {
      const det = e.response.data.detail;
      throw new Error(typeof det === 'string' ? det : JSON.stringify(det));
    }
    throw e instanceof Error ? e : new Error('Kiểm tra đăng ký thất bại');
  }
}
