import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from '@/components/app-shell'
import { features } from '@/features'
import { Home } from '@/pages/home'
import { Placeholder } from '@/pages/placeholder'
import { Settings } from '@/pages/settings'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          {features.map((f) => (
            <Route key={f.path} path={f.path} element={f.path === '/settings' ? <Settings /> : <Placeholder feature={f} />} />
          ))}
          <Route path="*" element={<p className="text-muted-foreground">No screen lives at this address. Use the menu to pick one.</p>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
