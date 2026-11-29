import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/customer.css'
import './styles/staff.css'
import App from './App.tsx'
import { CatalogProvider } from './state/catalog'
import { StoreProvider } from './state/StoreProvider.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CatalogProvider><StoreProvider>
      <App />
    </StoreProvider></CatalogProvider>
  </StrictMode>,
)
