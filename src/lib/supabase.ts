import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://psqdoybjtqqcsvsqntit.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBzcWRveWJqdHFxY3N2c3FudGl0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzcxODc3NTksImV4cCI6MjA5Mjc2Mzc1OX0.B_6amCudqn44rG8tb4Gi2fV0XksJiRekGAzf9_q4iyw';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
