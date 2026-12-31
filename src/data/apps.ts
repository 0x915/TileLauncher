import type { AppDefinition } from '@/types/launcher'
import { makeBackground } from '@/utils/backgrounds'

function app(
  id: string,
  name: string,
  sortKey: string,
  subtitle: string,
  icon: string,
  preset: string | [string, string],
  action: AppDefinition['action'],
  overrides: Record<string, unknown> = {},
): AppDefinition {
  return {
    id,
    name,
    sortKey,
    subtitle,
    icon,
    bg: makeBackground(preset),
    action,
    defaultW: 2,
    defaultH: 2,
    ...overrides,
  }
}

export const APP_CATALOG: AppDefinition[] = [
  app('edge', 'Microsoft Edge', 'E', '浏览器 · 快速访问', 'Compass', 'azure', { type: 'url', target: 'https://www.bing.com' }),
  app('explorer', '文件资源管理器', 'W', '文件与文件夹', 'FolderOpen', 'amber', { type: 'folder', target: 'C:\\Users\\Lin\\Documents' }),
  app('settings', '设置', 'S', '系统设置（模拟）', 'Settings', 'graphite', { type: 'app', target: 'ms-settings' }),
  app('terminal', '终端', 'Z', 'Windows Terminal · PowerShell', 'Terminal', 'graphite', { type: 'command', target: 'wt.exe', args: '-p PowerShell' }),
  app('vscode', 'Visual Studio Code', 'V', '代码编辑器', 'Code', 'indigo', { type: 'app', target: 'code' }),
  app('photos', '照片', 'Z', '查看与整理照片', 'Image', 'ocean', { type: 'app', target: 'ms-photos' }),
  app('music', '音乐', 'Y', '流媒体音乐（模拟）', 'Music', 'magenta', { type: 'app', target: 'spotify' }),
  app('mail', '邮件', 'Y', 'Outlook 邮件（模拟）', 'Mail', 'azure', { type: 'app', target: 'outlook' }),
  app('calendar', '日历', 'R', '日程与提醒', 'CalendarDays', ['#d83b01', '#ff8a00'], { type: 'app', target: 'outlook-calendar' }),
  app('calculator', '计算器', 'J', '标准与科学计算', 'Calculator', 'violet', { type: 'app', target: 'calc' }),
  app('notepad', '记事本', 'J', '纯文本笔记', 'StickyNote', 'amber', { type: 'app', target: 'notepad' }),
  app('paint', '画图', 'H', '轻量绘图工具', 'Brush', 'mint', { type: 'app', target: 'mspaint' }),
  app('camera', '相机', 'X', '拍摄照片与视频', 'Camera', 'coral', { type: 'app', target: 'ms-camera' }),
  app('weather', '天气', 'T', '24° 晴 · 上海', 'CloudSun', ['#0284c7', '#38bdf8'], { type: 'app', target: 'msn-weather' }),
  app('store', 'Microsoft Store', 'S', '应用与游戏商店', 'Store', 'ocean', { type: 'app', target: 'ms-windows-store' }),
  app('xbox', 'Xbox', 'Y', '游戏与社交（模拟）', 'Gamepad2', 'mint', { type: 'app', target: 'xbox' }),
  app('maps', '地图', 'D', '地点与路线', 'MapPin', ['#0f766e', '#2dd4bf'], { type: 'app', target: 'maps' }),
  app('clock', '时钟', 'S', '闹钟、计时器与秒表', 'Clock', 'indigo', { type: 'app', target: 'ms-clock' }),
  app('news', '新闻', 'X', '资讯与天气头条', 'Newspaper', 'coral', { type: 'app', target: 'msn-news' }),
  app('recorder', '录音机', 'L', '语音备忘', 'Headphones', 'violet', { type: 'app', target: 'sound-recorder' }),
]

export function findApp(id: string): AppDefinition | undefined {
  return APP_CATALOG.find((item) => item.id === id)
}
