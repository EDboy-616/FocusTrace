//! One local, non-blocking command pipe per UI lifetime. No listening socket.
use std::{
    fs::File,
    io::{self, Read, Write},
    os::windows::io::{AsRawHandle, FromRawHandle},
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::INVALID_HANDLE_VALUE,
    Storage::FileSystem::{FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX},
    System::Pipes::*,
};

pub struct Pipe {
    file: File,
    pub name: String,
    connected: bool,
    incoming: String,
    outgoing: Vec<u8>,
}
impl Pipe {
    pub fn create(generation: u64) -> io::Result<Self> {
        let name = format!(
            r"\\.\pipe\TimeTrace-041-{}-{}",
            std::process::id(),
            generation
        );
        let wide = name.encode_utf16().chain([0]).collect::<Vec<_>>();
        // SAFETY: the name is null terminated. File owns the successful handle.
        let h = unsafe {
            CreateNamedPipeW(
                wide.as_ptr(),
                PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
                PIPE_NOWAIT | PIPE_REJECT_REMOTE_CLIENTS,
                1,
                8192,
                8192,
                0,
                null(),
            )
        };
        if h == INVALID_HANDLE_VALUE {
            return Err(io::Error::last_os_error());
        }
        // The first non-blocking connect puts the pipe into the listening state.
        let file = unsafe {
            ConnectNamedPipe(h, null_mut());
            File::from_raw_handle(h)
        };
        Ok(Self {
            file,
            name,
            connected: false,
            incoming: String::new(),
            outgoing: Vec::new(),
        })
    }

    pub fn send(&mut self, line: &str) -> io::Result<()> {
        if self.outgoing.len() > 4096 {
            return Err(io::Error::other("UI queue full"));
        }
        self.outgoing.extend_from_slice(line.as_bytes());
        self.outgoing.push(b'\n');
        if self.connected {
            self.flush()?;
        }
        Ok(())
    }
    fn flush(&mut self) -> io::Result<()> {
        if !self.outgoing.is_empty() {
            let size = self.file.write(&self.outgoing)?;
            self.outgoing.drain(..size);
        }
        Ok(())
    }
    pub fn poll(&mut self, child: u32) -> io::Result<Vec<String>> {
        let h = self.file.as_raw_handle();
        if !self.connected {
            let mut pid = 0;
            // Only our own child may receive commands, including QA commands.
            if unsafe { GetNamedPipeClientProcessId(h, &mut pid) } == 0 || pid == 0 {
                return Ok(vec![]);
            }
            if pid != child {
                return Err(io::Error::other("unexpected UI peer"));
            }
            self.connected = true;
        }
        self.flush()?;
        let mut avail = 0;
        if unsafe { PeekNamedPipe(h, null_mut(), 0, null_mut(), &mut avail, null_mut()) } == 0 {
            return Err(io::Error::last_os_error());
        }
        if avail == 0 {
            return Ok(vec![]);
        }
        let mut data = [0u8; 512];
        let n = self.file.read(&mut data)?;
        self.incoming
            .push_str(std::str::from_utf8(&data[..n]).map_err(io::Error::other)?);
        let mut lines = vec![];
        while let Some(i) = self.incoming.find('\n') {
            lines.push(self.incoming[..i].to_owned());
            self.incoming.drain(..=i);
        }
        if self.incoming.len() > 128 {
            return Err(io::Error::other("oversized UI message"));
        }
        Ok(lines)
    }
}
