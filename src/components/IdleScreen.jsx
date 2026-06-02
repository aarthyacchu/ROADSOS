import React from 'react'
import { useApp } from '../AppContext'
import AlitaHud from './AlitaHud'

export default function IdleScreen() {
  const { activateDriveMode } = useApp()

  return <AlitaHud onActivate={activateDriveMode} />
}
