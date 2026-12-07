import type { WaterPetAPI } from '../shared/contracts'

declare global {
  interface Window {
    waterPet: WaterPetAPI
  }
}
