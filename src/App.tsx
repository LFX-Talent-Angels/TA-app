import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from '@/components/app-shell'
import { features } from '@/features'
import { Chat } from '@/pages/chat'
import { Home } from '@/pages/home'
import { NodePage } from '@/pages/node'
import { Placeholder } from '@/pages/placeholder'
import { Search } from '@/pages/search'
import { Settings } from '@/pages/settings'

const screens: Record<string, React.ReactNode> = { '/chat': <Chat />, '/search': <Search />, '/settings': <Settings /> }

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          {features.map((f) => (
            <Route key={f.path} path={f.path} element={screens[f.path] ?? <Placeholder feature={f} />} />
          ))}
          <Route path="/node/:id" element={<NodePage />} />
          <Route path="*" element={<p className="text-muted-foreground">No screen lives at this address. Use the menu to pick one.</p>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
