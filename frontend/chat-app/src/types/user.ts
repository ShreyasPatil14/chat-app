export interface UserResponse {
  id: number
  username: string
}

export interface UserSearchResult extends UserResponse {
  blockedByMe: boolean
}