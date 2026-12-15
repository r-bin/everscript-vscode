local t = emu.memType
local f = 0
local inRoom = 0
local nmiStart = nil
local done = false
local maxFrames = 1500
local bg0 = {}
local minTotalLru = 96
local lruCycles = 0
local badDma = 0
local bgDiffs = 0

local function emit(tag, name, detail)
  local d = tostring(detail or ""):gsub('"', '\\"')
  print(string.format('%s {"name":"%s","detail":"%s"}', tag, name, d))
end

local function u16(mem, addr)
  return emu.read(addr, mem, false) + emu.read(addr + 1, mem, false) * 256
end

local function countVisibleSprites()
  local n = 0
  for i = 0, 127 do
    local y = emu.read(i * 4 + 1, t.snesSpriteRam, false)
    if y > 0 and y < 224 then n = n + 1 end
  end
  return n
end

local function countChain(startAddr)
  local cur = emu.read(startAddr, t.snesWorkRam, false)
  local seen = {}
  local n = 0
  local cycle = false
  while cur < 0x60 and n < 120 do
    if seen[cur] then cycle = true; break end
    seen[cur] = true
    cur = emu.read(0xAB18 + cur, t.snesWorkRam, false)
    n = n + 1
  end
  return n, cycle
end

emu.addEventCallback(function()
  if inRoom > 15 and inRoom <= 45 then
    emu.setInput({ up = true }, 0)
  elseif inRoom > 45 and inRoom <= 115 then
    emu.setInput({ r = true, left = true }, 0)
  elseif inRoom > 115 and inRoom <= 185 then
    emu.setInput({ r = true, down = true }, 0)
  elseif inRoom > 185 and inRoom <= 255 then
    emu.setInput({ r = true, right = true }, 0)
  elseif inRoom > 255 and inRoom <= 315 then
    emu.setInput({ r = true, up = true }, 0)
  elseif inRoom > 315 and inRoom <= 340 then
    emu.setInput({ r = true }, 0)
  else
    emu.setInput({}, 0)
  end
end, emu.eventType.inputPolled)

emu.addEventCallback(function()
  if done then return end
  f = f + 1
  local room = emu.read(0x0ADB, t.snesWorkRam, false)
  if room == 0x15 then
    inRoom = inRoom + 1
    if nmiStart == nil then nmiStart = u16(t.snesWorkRam, 0x0100) end
    if inRoom == 15 then
      for i = 0, 1023 do bg0[i] = emu.read(i * 16, t.snesVideoRam, false) end
    elseif inRoom > 15 then
      local nFree, cycFree = countChain(0xAB78)
      local nUsed, cycUsed = countChain(0xAB79)
      local total = nFree + nUsed
      if total < minTotalLru then minTotalLru = total end
      if cycFree or cycUsed then lruCycles = lruCycles + 1 end
      local cd = u16(t.snesWorkRam, 0x00CD)
      for off = 0, math.min(cd, 128) - 2, 2 do
        local dst = u16(t.snesWorkRam, 0x163C + off)
        if dst ~= 0 and (dst < 0x6000 or dst >= 0x8000) then badDma = badDma + 1 end
      end
    end
    if inRoom == 345 then
      for i = 0, 1023 do
        if bg0[i] ~= nil and bg0[i] ~= emu.read(i * 16, t.snesVideoRam, false) then bgDiffs = bgDiffs + 1 end
      end
      local formReq = u16(t.snesWorkRam, 0x2363)
      local sprites = countVisibleSprites()
      local nmiNow = u16(t.snesWorkRam, 0x0100)
      emit("OE_PASS", "entered_brians_room", string.format("room=0x%02X frame=%d", room, f))
      if formReq == 10 then
        emit("OE_PASS", "dog_form_index_4", string.format("DOG_FORM_INDEX=%d", formReq))
      else
        emit("OE_FAIL", "dog_form_index_4", string.format("expected DOG_FORM_INDEX=10 got %d", formReq))
      end
      if sprites >= 4 and nmiNow ~= nmiStart then
        emit("OE_PASS", "sprites_and_nmi", string.format("oam=%d nmi=%d->%d", sprites, nmiStart, nmiNow))
      else
        emit("OE_FAIL", "sprites_and_nmi", string.format("oam=%d nmi=%d->%d", sprites, nmiStart, nmiNow))
      end
      if minTotalLru == 96 and lruCycles == 0 and badDma == 0 and bgDiffs <= 20 then
        emit("OE_PASS", "lru_16x16_intact", string.format("minLru=%d cycles=%d badDma=%d bgDiffs=%d", minTotalLru, lruCycles, badDma, bgDiffs))
      else
        emit("OE_FAIL", "lru_16x16_intact", string.format("minLru=%d cycles=%d badDma=%d bgDiffs=%d", minTotalLru, lruCycles, badDma, bgDiffs))
      end
      local png = emu.takeScreenshot()
      if png and #png > 0 then
        local hex = png:gsub(".", function(ch) return string.format("%02x", string.byte(ch)) end)
        print("OE_PNGHEX ever_pupper " .. hex)
      end
      print('OE_DONE {"frame":' .. f .. '}')
      done = true
      emu.stop(0)
    end
  end
  if f >= maxFrames and not done then
    emit("OE_FAIL", "entered_brians_room", string.format("timed out waiting for room 0x15 (last=0x%02X)", room))
    print('OE_DONE {"frame":' .. f .. '}')
    done = true
    emu.stop(0)
  end
end, emu.eventType.endFrame)
