import { api } from './axios'
import type { UserSearchResult } from '../types/user'

export const searchUsers = (username: string) =>
  api
    .get<UserSearchResult[]>('/api/users/search', { params: { username } })
    .then((res) => res.data)