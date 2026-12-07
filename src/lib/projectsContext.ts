import { createContext } from 'react';
import type { Project } from './projects';

/** รายชื่อวิชา/โปรเจกต์ทั้งหมด ให้ฟอร์มแก้งานในแต่ละแถวเลือกวิชาได้โดยไม่ต้องส่ง props ผ่านทุกชั้น */
export const ProjectsContext = createContext<Project[]>([]);
