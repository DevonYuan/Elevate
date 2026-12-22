/// <reference types="expo/types" />

declare namespace NodeJS {
  interface ProcessEnv {
    /** Base URL of the Spring Boot backend (defaults to http://localhost:8080). */
    EXPO_PUBLIC_API_URL?: string
  }
}
