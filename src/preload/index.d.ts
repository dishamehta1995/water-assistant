import type { WaterAssistantAPI } from '../shared/contracts'

declare global {
  interface Window {
    waterAssistant: WaterAssistantAPI
  }
}
