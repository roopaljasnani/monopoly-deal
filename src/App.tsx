import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { GameOverScreen } from "./screens/GameOverScreen";
import { GameScreen } from "./screens/GameScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { HowToPlayScreen } from "./screens/HowToPlayScreen";
import { LobbyScreen } from "./screens/LobbyScreen";
import { ModeScreen } from "./screens/ModeScreen";
import { OnlineScreen } from "./screens/OnlineScreen";
import { RulesScreen } from "./screens/RulesScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { SetupScreen } from "./screens/SetupScreen";
import { useSettings } from "./store/settingsStore";

export function App() {
  const theme = useSettings((s) => s.tableTheme);
  useEffect(() => {
    document.documentElement.dataset.table = theme;
  }, [theme]);
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/mode" element={<ModeScreen />} />
        <Route path="/setup/:mode" element={<SetupScreen />} />
        <Route path="/online" element={<OnlineScreen />} />
        <Route path="/join/:code" element={<OnlineScreen />} />
        <Route path="/lobby" element={<LobbyScreen />} />
        <Route path="/game" element={<GameScreen />} />
        <Route path="/over" element={<GameOverScreen />} />
        <Route path="/how-to-play" element={<HowToPlayScreen />} />
        <Route path="/rules" element={<RulesScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
