import { z } from 'zod';
export const attendanceInput=z.object({ classId:z.string().uuid(), sectionId:z.string().uuid(), subjectId:z.string().uuid(), heldOn:z.string().date(), topic:z.string().min(2).max(500), records:z.array(z.object({studentId:z.string().uuid(),status:z.enum(['present','absent','late','excused','no_class'])})).min(1) });
export const leaveInput=z.object({ startsOn:z.string().date(), endsOn:z.string().date(), reason:z.string().min(3).max(1000) }).refine(x=>x.endsOn>=x.startsOn,{message:'End date must not precede start date'});
