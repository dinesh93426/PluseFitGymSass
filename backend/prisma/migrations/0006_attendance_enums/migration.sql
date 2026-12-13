-- AlterEnum
ALTER TYPE "AttendanceMethod" ADD VALUE 'QR_CODE';
ALTER TYPE "AttendanceMethod" ADD VALUE 'MANUAL';
ALTER TYPE "AttendanceMethod" ADD VALUE 'RFID';
ALTER TYPE "AttendanceMethod" ADD VALUE 'BIOMETRIC';
ALTER TYPE "AttendanceMethod" ADD VALUE 'MEMBER_PORTAL';

-- AlterEnum
ALTER TYPE "AttendanceStatus" ADD VALUE 'CHECKED_IN';
ALTER TYPE "AttendanceStatus" ADD VALUE 'CHECKED_OUT';
ALTER TYPE "AttendanceStatus" ADD VALUE 'CANCELLED';
