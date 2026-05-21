/**
 * Socket.IO instance management.
 * The custom server stores the io instance globally,
 * and API routes retrieve it from here.
 */

let io = null;

export function setIO(ioInstance) {
  io = ioInstance;
}

export function getIO() {
  return io;
}
