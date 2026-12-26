/// <reference types="expo/types" />

declare namespace NodeJS {
  interface ProcessEnv {
    /**
     * Base URL of the Spring Boot backend. When unset, dev runs infer the computer's
     * LAN host on phones (http://<LAN-IP>:8080), Android emulators use
     * http://10.0.2.2:8080, and web/iOS fall back to http://localhost:8080.
     */
    EXPO_PUBLIC_API_URL?: string
  }
}
