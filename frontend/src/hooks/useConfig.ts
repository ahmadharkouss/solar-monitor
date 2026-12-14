import { api } from '../api/client'
import { useFetch } from './useFetch'

export function useConfig() {
  return useFetch(() => api.config(), 'config').data
}
