export type ShapeType = 'line' | 'arrow' | 'rect' | 'ellipse';

export type ToolType =
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | ShapeType
  | 'laser'
  | 'text'
  | 'pan'
  | 'moveMedia';

export type BackgroundStyle =
  | 'blank'
  | 'ruled'
  | 'grid'
  | 'dotted'
  | 'cornell'
  | 'blackboard';

export type StickyColor = 'yellow' | 'blue' | 'green' | 'pink';

export interface Point {
  x: number;
  y: number;
}

export interface StrokeObject {
  id: string;
  userId: string;
  color: string;
  size: number;
  points: Point[];
  isEraser?: boolean;
  isHighlighter?: boolean;
  createdAt: number;
}

export interface ShapeObject {
  id: string;
  userId: string;
  type: ShapeType;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
  createdAt: number;
}

export interface TextObject {
  id: string;
  userId: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  createdAt: number;
}

export interface StickyNoteObject {
  id: string;
  userId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: StickyColor;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface SideNoteData {
  content: string;
  updatedAt: number;
  updatedBy?: string;
}

export interface MediaObject {
  id: string;
  type: 'image' | 'pdf-page';
  src: string;
  fileName: string;
  x: number;
  y: number;
  width: number;
  height: number;
  naturalWidth: number;
  naturalHeight: number;
  pdfDocId?: string;
  page?: number;
  totalPages?: number;
  uploaderId: string;
}

export interface BoardPage {
  id: string;
  name: string;
  starred?: boolean;
  strokes: StrokeObject[];
  shapes: ShapeObject[];
  textItems: TextObject[];
  stickyNotes: StickyNoteObject[];
  sideNote: SideNoteData;
  mediaItems: MediaObject[];
  backgroundStyle: BackgroundStyle;
}

export interface BoardState {
  boards: BoardPage[];
  activeBoardId: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  userColor: string;
  text: string;
  createdAt: number;
}

export interface LaserPointPacket {
  boardId: string;
  userId: string;
  color: string;
  x: number;
  y: number;
  trailId: string;
}

export interface PeerUser {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  isMicMuted?: boolean;
  isCamOn?: boolean;
  joinedAt: number;
}

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface CameraState {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'neutral' | 'success' | 'warning' | 'error';
}

export type SyncMessage =
  | { type: 'HELLO'; userName: string; isMicMuted?: boolean; isCamOn?: boolean }
  | { type: 'BYE' }
  | {
      type: 'FULL_SYNC';
      state: BoardState;
      chatMessages: ChatMessage[];
      users: PeerUser[];
      roomCode: string;
      hostId: string;
    }
  | { type: 'USERS_UPDATE'; users: PeerUser[]; toast?: string }
  | { type: 'MIC_STATE_SET'; userId: string; isMuted: boolean }
  | { type: 'CAM_STATE_SET'; userId: string; isCamOn: boolean }
  | { type: 'STROKE_UPSERT'; boardId: string; stroke: StrokeObject }
  | { type: 'STROKE_REMOVE'; boardId: string; strokeId: string }
  | { type: 'SHAPE_UPSERT'; boardId: string; shape: ShapeObject }
  | { type: 'SHAPE_REMOVE'; boardId: string; shapeId: string }
  | { type: 'TEXT_UPSERT'; boardId: string; textObj: TextObject }
  | { type: 'TEXT_REMOVE'; boardId: string; textId: string }
  | { type: 'STICKY_UPSERT'; boardId: string; sticky: StickyNoteObject }
  | { type: 'STICKY_REMOVE'; boardId: string; stickyId: string }
  | { type: 'BOARD_SIDE_NOTE_SET'; boardId: string; sideNote: SideNoteData }
  | { type: 'MEDIA_ADD'; boardId: string; items: MediaObject[] }
  | {
      type: 'MEDIA_UPSERT';
      boardId: string;
      media: MediaObject;
      clearAnnotations?: boolean;
    }
  | {
      type: 'MEDIA_TRANSFORM';
      boardId: string;
      mediaId: string;
      x: number;
      y: number;
      width: number;
      height: number;
    }
  | { type: 'MEDIA_REMOVE'; boardId: string; mediaId: string }
  | {
      type: 'PDF_PAGE_REQUEST';
      boardId: string;
      mediaId: string;
      targetPage: number;
      clearAnnotations: boolean;
    }
  | { type: 'BOARD_PAGE_ADD'; page: BoardPage; switchTo?: boolean }
  | { type: 'BOARD_PAGE_SELECT'; boardId: string }
  | { type: 'BOARD_PAGE_DELETE'; boardId: string }
  | { type: 'BOARD_PAGE_RENAME'; boardId: string; name: string }
  | { type: 'BOARD_PAGE_STAR_SET'; boardId: string; starred: boolean }
  | {
      type: 'BOARD_BACKGROUND_SET';
      boardId: string;
      backgroundStyle: BackgroundStyle;
    }
  | { type: 'BOARD_CLEAR'; boardId: string; includeMedia?: boolean }
  | { type: 'SESSION_RESTORE'; state: BoardState }
  | { type: 'LASER_POINT'; payload: LaserPointPacket }
  | { type: 'CHAT_MESSAGE'; message: ChatMessage };

export const INK_COLORS = [
  { name: 'Ink Black', hex: '#0F172A' },
  { name: 'Cobalt Blue', hex: '#2563EB' },
  { name: 'Crimson', hex: '#DC2626' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Slate', hex: '#64748B' },
  { name: 'Chalk White', hex: '#F8FAFC' },
] as const;

export const USER_BADGE_COLORS = [
  '#2563EB',
  '#059669',
  '#D97706',
  '#7C3AED',
  '#DC2626',
  '#0891B2',
  '#DB2777',
  '#4F46E5',
] as const;
