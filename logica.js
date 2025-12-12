const COLORS = {
    R_TYPE: '#d19a66', // Naranja suave
    I_TYPE: '#4ec9b0', // Turquesa
    S_TYPE: '#ce9178', // Rojo ladrillo
    B_TYPE: '#c586c0', // Purpura
    J_TYPE: '#569cd6', // Azul VS Code
    DEFAULT: '#808080' // Gris
};

const REG_Nombres = Array.from({length:32}, (_,i) => i===0?"zero":i===1?"ra":i===2?"sp":`x${i}`);

const Editor = {
    init: function() {
        const ta = document.getElementById('code-editor');
        const pre = document.getElementById('highlighting-content');
        const ln = document.getElementById('line-numbers');
        
        const update = () => {
            let txt = ta.value;
            pre.parentElement.scrollTop = ta.scrollTop;
            pre.parentElement.scrollLeft = ta.scrollLeft;
            ln.scrollTop = ta.scrollTop;
            
            let html = txt.replace(/&/g, "&amp;").replace(/</g, "&lt;")
                .replace(/#.*/g, m => `<span class="c-com">${m}</span>`)
                .replace(/\b(add|sub|mul|and|or|sll|srl)\b/gi, '<span class="c-op r">$&</span>')
                .replace(/\b(addi|lw|jalr|slti|slli|srli)\b/gi, '<span class="c-op i">$&</span>')
                .replace(/\b(sw|sb)\b/gi, '<span class="c-op s">$&</span>')
                .replace(/\b(beq|bne|blt|bge)\b/gi, '<span class="c-op b">$&</span>')
                .replace(/\b(jal|lui)\b/gi, '<span class="c-op j">$&</span>')
                .replace(/\b(x\d+|zero|ra|sp|t\d+|a\d+|s\d+|fp|gp|tp)\b/g, '<span class="c-reg">$&</span>')
                .replace(/\b(-?\d+|0x[0-9a-f]+)\b/g, '<span class="c-imm">$&</span>');
            
            if(txt.endsWith('\n')) html+=' ';
            pre.innerHTML = html;
            ln.innerHTML = txt.split('\n').map((_,i)=>i+1).join('<br>');
        };

        ta.addEventListener('input', update);
        ta.addEventListener('scroll', ()=>{ 
            pre.parentElement.scrollTop=ta.scrollTop; 
            ln.scrollTop=ta.scrollTop; 
        });
        ta.addEventListener('keydown', e=>{
            if(e.key==='Tab'){
                e.preventDefault();
                document.execCommand('insertText',false,'  ');
            }
        });
        
        ta.value = "";
        update();
    },
    getColor: (op) => {
        if(!op) return COLORS.DEFAULT;
        op = op.toLowerCase();
        if(['sw'].includes(op)) return COLORS.S_TYPE;
        if(['beq','bne','blt','bge'].includes(op)) return COLORS.B_TYPE;
        if(['jal'].includes(op)) return COLORS.J_TYPE;
        if(['lw','addi','slli','srli','jalr'].includes(op)) return COLORS.I_TYPE;
        return COLORS.R_TYPE;
    }
};

const diag = {
    zoom: 1,
    init: function() { this.reset(); },
    reset: function() {
        document.querySelectorAll('.wires-active path').forEach(p => {
            p.style.stroke = 'none'; 
            p.style.filter = 'none'; 
            p.removeAttribute('marker-end');
        });
        document.querySelectorAll('.comp').forEach(c => {
            c.style.strokeWidth = '2px';
            c.style.filter = 'drop-shadow(0 0 2px rgba(0,0,0,0.5))';
            c.style.stroke = '';
        });
    },
    zoomIn: function(){ this.zoom = Math.min(this.zoom+0.2, 3); this.apply(); },
    zoomOut: function(){ this.zoom = Math.max(this.zoom-0.2, 0.5); this.apply(); },
    resetZoom: function(){ this.zoom = 1; this.apply(); },
    apply: function(){ 
        const el=document.getElementById('diagram-content');
        el.style.transform=`scale(${this.zoom})`; el.style.transformOrigin='center center';
    },
    active: function(id, color) {
        const el = document.getElementById(id);
        if(el) {
            el.style.stroke = color; 
            el.style.strokeWidth = '3px';
            if(!id.includes('bus')) el.setAttribute('marker-end', 'url(#arrow-active)');
            // Efecto Glow Neon
            el.style.filter = `drop-shadow(0 0 5px ${color})`;
        }
    },
    update: function(i) {
        this.reset();
        if(!i) return;
        const c = Editor.getColor(i.op);
        
        this.active('w-pc-out','#fff'); this.active('w-pc-adder','#fff');
        this.active('w-instr-bus', c); this.active('w-ctrl-in', c);
        this.active('w-rs1', c); 
        if(!i.useImm) this.active('w-rs2', c);
        
        this.active('w-reg1', c);
        if(i.useImm) {
            this.active('w-imm-in', c); this.active('w-imm-out', c); this.active('w-mux-imm', c);
        } else {
            this.active('w-reg2', c); this.active('w-mux-reg', c);
        }
        this.active('w-alu-in', c);
        
        if(i.memWrite) {
            this.active('w-alu-res',c); this.active('w-reg2',c); this.active('w-store-data',c);
            //ilumina memoria de datoss
            const mem = document.querySelectorAll('.comp-mem')[1];
            if(mem) { mem.style.stroke = c; mem.style.filter = `drop-shadow(0 0 8px ${c})`; }
        } else if(i.memRead) {
            this.active('w-alu-res',c); this.active('w-mem-read',c);
            const mem = document.querySelectorAll('.comp-mem')[1];
            if(mem) { mem.style.stroke = c; mem.style.filter = `drop-shadow(0 0 8px ${c})`; }
        } else {
            this.active('w-wb-bypass',c);
        }
        
        if(i.regWrite) {
            this.active('w-wb-final',c); 
            //ilummina bancode regitros
            const reg = document.querySelector('.comp-reg');
            if(reg) { reg.style.stroke = c; reg.style.filter = `drop-shadow(0 0 8px ${c})`; }
        }
    }
};

class Assembler {
    constructor() { this.labels = {}; }
    
    assemble(src) {
        const lines = src.split('\n');
        const cleaned = [];
        let pc = 0;
        this.labels = {};

        lines.forEach((l, idx) => {
            let t = l.split('#')[0].trim();
            if(!t) return;
            if(t.includes(':')) {
                const p = t.split(':');
                if(p[0].trim()) this.labels[p[0].trim()] = pc * 4;
                t = p[1]?p[1].trim():'';
            }
            if(t) { cleaned.push({text:t, addr:pc*4, line:idx}); pc++; }
        });

        return cleaned.map(i => {
            try {
                return { binary: this.parse(i.text, i.addr), addr: i.addr, text: i.text, type: i.text.split(' ')[0] };
            } catch(e) { throw new Error(`Línea ${i.line+1}: ${e.message}`); }
        });
    }

    parse(asm, addr) {
        const t = asm.replace(/,/g,' ').trim().split(/\s+/);
        const op = t[0].toLowerCase();
        
        if(op==='nop') return 0x13; 
        
        if(['add','sub','mul','and','or','slt'].includes(op)) return this.encR(op, t[1], t[2], t[3]);
        
        if(['addi','lw','jalr','slli','srli'].includes(op)) {
            if(op==='lw') {
                const m = t[2].match(/(-?\d+)\((.+)\)/);
                return this.encI(op, t[1], m[2], parseInt(m[1]));
            }
            return this.encI(op, t[1], t[2], parseInt(t[3]));
        }
        if(op==='sw') {
            const m = t[2].match(/(-?\d+)\((.+)\)/);
            return this.encS(op, t[1], m[2], parseInt(m[1]));
        }
        if(['beq','bne','blt','bge'].includes(op)) return this.encB(op, t[1], t[2], t[3], addr);
        if(op==='jal') return this.encJ(op, t[1], t[2], addr);
        
        throw new Error("Instrucción no soportada: "+op);
    }

    reg(r) { 
        if(!r) return 0;
        const abi = {
            "zero":0, "ra":1, "sp":2, "gp":3, "tp":4, "t0":5, "t1":6, "t2":7,
            "s0":8, "s1":9, "a0":10, "a1":11, "a2":12, "a3":13, "a4":14, "a5":15,
            "a6":16, "a7":17, "s2":18, "s3":19, "s4":20, "s5":21, "s6":22, "s7":23,
            "s8":24, "s9":25, "s10":26, "s11":27, "t3":28, "t4":29, "t5":30, "t6":31, "fp":8
        };
        if(abi.hasOwnProperty(r)) return abi[r];
        if(r.startsWith('x')) return parseInt(r.substring(1));
        return 0; 
    }

    encR(op, rd, rs1, rs2) {
        let f7 = 0, f3 = 0;
        if(op==='sub') f7 = 0x20;
        if(op==='mul') f7 = 0x01; 
        if(op==='slt') f3 = 0x2;
        if(op==='and') f3 = 0x7;
        if(op==='or') f3 = 0x6;
        return (f7<<25)|(this.reg(rs2)<<20)|(this.reg(rs1)<<15)|(f3<<12)|(this.reg(rd)<<7)|0x33;
    }
    encI(op, rd, rs1, imm) {
        let opcode = 0x13; 
        let f3 = 0;
        let finalImm = imm & 0xFFF;

        if(op==='lw') { opcode = 0x03; f3 = 2; }
        if(op==='jalr') { opcode = 0x67; f3 = 0; }
        
        if(op==='slli') { f3 = 1; finalImm = imm & 0x1F; } 
        if(op==='srli') { f3 = 5; finalImm = imm & 0x1F; }
        
        return (finalImm<<20)|(this.reg(rs1)<<15)|(f3<<12)|(this.reg(rd)<<7)|opcode;
    }
    encS(op, rs2, rs1, imm) {
        return ((imm>>5&0x7F)<<25)|(this.reg(rs2)<<20)|(this.reg(rs1)<<15)|((imm&0x1F)<<7)|0x23;
    }
    encB(op, rs1, rs2, lbl, pc) {
        let off = this.labels[lbl] - pc;
        let f3 = 0;
        if(op === 'bne') f3 = 1;
        if(op === 'blt') f3 = 4;
        if(op === 'bge') f3 = 5;
        return ((off>>12&1)<<31)|((off>>5&0x3F)<<25)|(this.reg(rs2)<<20)|(this.reg(rs1)<<15)|(f3<<12)|((off>>1&0xF)<<8)|((off>>11&1)<<7)|0x63;
    }
    encJ(op, rd, lbl, pc) {
        let off = this.labels[lbl] - pc;
        return ((off>>20&1)<<31)|((off>>1&0x3FF)<<21)|((off>>11&1)<<20)|((off>>12&0xFF)<<12)|(this.reg(rd)<<7)|0x6F;
    }
}

class Processor {
    constructor() {
        this.mem = new Uint8Array(4096);
        this.regs = new Int32Array(32);
        this.reset();
    }
    reset() {
        this.mem.fill(0); this.regs.fill(0); this.regs[2]=4092; 
        this.pc = 0; this.cycles = 0;
        this.pipe = { IF:{pc:0}, ID:{pc:0}, EX:{pc:0}, MEM:{pc:0}, WB:{pc:0} };
    }
    load(bin) {
        this.reset();
        bin.forEach(i => {
            this.mem[i.addr]=i.binary&0xFF; this.mem[i.addr+1]=(i.binary>>8)&0xFF;
            this.mem[i.addr+2]=(i.binary>>16)&0xFF; this.mem[i.addr+3]=(i.binary>>24)&0xFF;
        });
    }
    r32(a) { if(a>=4096)return 0; return this.mem[a]|(this.mem[a+1]<<8)|(this.mem[a+2]<<16)|(this.mem[a+3]<<24); }
    w32(a, v) { if(a>=4096)return; this.mem[a]=v&0xFF; this.mem[a+1]=(v>>8)&0xFF; this.mem[a+2]=(v>>16)&0xFF; this.mem[a+3]=(v>>24)&0xFF; }
    
    step() {
        this.cycles++;
        this.stageWB();
        this.stageMEM();
        this.stageEX();
        this.stageID();
        this.stageIF();
    }

    stageIF() {
        const raw = this.r32(this.pc);
        const currentPC = this.pc; 
        if(raw===0 && this.pc>200) { this.pipe.IF={}; return; }
        this.pipe.IF.instr = this.dec(raw);
        this.pipe.IF.pc = currentPC;
        this.pipe.ID = {...this.pipe.IF};
        this.pc += 4;
    }
    stageID() {}
    stageEX() {
        const p = this.pipe.EX = {...this.pipe.ID};
        const i = p.instr;
        if(!i) return;

        const v1 = this.regs[i.rs1];
        const v2 = this.regs[i.rs2];
        const op2 = i.useImm ? i.imm : v2;
        let res = 0;

        if(i.aluOp === 'ADD') res = v1 + op2;
        else if(i.aluOp === 'SUB') res = v1 - op2;
        else if(i.aluOp === 'MUL') res = Math.imul(v1, op2);
        else if(i.aluOp === 'AND') res = v1 & op2;
        else if(i.aluOp === 'OR') res = v1 | op2;
        else if(i.aluOp === 'SLL') res = v1 << op2;
        else if(i.aluOp === 'SRL') res = v1 >>> op2;
        
        this.pipe.MEM = { instr: i, aluRes: res, writeData: v2, pc: p.pc };

        if(i.isBranch) {
            let take = false;
            if(i.op === 'beq') take = (v1 === v2);
            else if(i.op === 'bne') take = (v1 !== v2);
            else if(i.op === 'blt') take = (v1 < v2);
            else if(i.op === 'bge') take = (v1 >= v2);
            
            if(take) {
                this.pc = p.pc + i.imm;
                this.pipe.ID = {}; this.pipe.IF = {};
            }
        }
    }

    stageMEM() {
        const p = this.pipe.MEM;
        const i = p.instr;
        if(!i) { this.pipe.WB={}; return; }
        
        let res = p.aluRes;
        if(i.memWrite) this.w32(res, p.writeData);
        else if(i.memRead) res = this.r32(res);
        this.pipe.WB = { instr: i, result: res };
    }

    stageWB() {
        const i = this.pipe.WB.instr;
        if(i && i.regWrite && i.rd!==0) this.regs[i.rd] = this.pipe.WB.result;
    }

    dec(raw) {
        const op = raw&0x7F;
        let info = { raw, rd:(raw>>7)&0x1F, rs1:(raw>>15)&0x1F, rs2:(raw>>20)&0x1F, op:'???', regWrite:false, memRead:false, memWrite:false, useImm:false, imm:0, aluOp:'ADD' };
        
        if(op===0x33) { 
            info.regWrite=true;
            const f7 = (raw>>25)&0x7F;
            const f3 = (raw>>12)&7;
            
            if(f7===1) { info.op='mul'; info.aluOp='MUL'; }
            else if(f3===0 && f7===32) { info.op='sub'; info.aluOp='SUB'; }
            else if(f3===0) { info.op='add'; info.aluOp='ADD'; }
            else if(f3===7) { info.op='and'; info.aluOp='AND'; }
            else if(f3===6) { info.op='or'; info.aluOp='OR'; }
        }
        else if(op===0x13) { 
            info.regWrite=true; info.useImm=true; info.imm=this.sext(raw>>20, 12); 
            const f3 = (raw>>12)&7;
            if(f3===0) { info.op='addi'; info.aluOp='ADD'; }
            else if(f3===1) { info.op='slli'; info.aluOp='SLL'; info.imm=(raw>>20)&0x1F; }
            else if(f3===5) { info.op='srli'; info.aluOp='SRL'; info.imm=(raw>>20)&0x1F; }
        }
        else if(op===0x03) { info.regWrite=true; info.memRead=true; info.useImm=true; info.imm=this.sext(raw>>20, 12); info.op='lw'; }
        else if(op===0x23) { info.memWrite=true; info.useImm=true; info.imm=this.sext(((raw>>25)<<5)|((raw>>7)&0x1F), 12); info.op='sw'; }
        else if(op===0x63) { 
            info.isBranch=true; 
            const f3 = (raw>>12)&7;
            if(f3 === 0) info.op = 'beq';
            else if(f3 === 1) info.op = 'bne';
            else if(f3 === 4) info.op = 'blt';
            else if(f3 === 5) info.op = 'bge';
            
            const i12 = (raw>>31)&1; const i105 = (raw>>25)&0x3F; const i41 = (raw>>8)&0xF; const i11 = (raw>>7)&1;
            info.imm = this.sext((i12<<12)|(i11<<11)|(i105<<5)|(i41<<1), 13);
        }
        return info;
    }
    sext(val, bits) { const shift = 32 - bits; return (val << shift) >> shift; }
}

const cpu = new Processor();
const asm = new Assembler();

const app = {
    timer: null,
    init: function() { Editor.init(); diag.init(); this.ui(); },
    
    assemble: function() {
        try {
            const bin = asm.assemble(document.getElementById('code-editor').value);
            cpu.load(bin);
            document.getElementById('assembly-view').innerHTML = bin.map(l=>
                `<div class="asm-line"><span class="asm-addr">0x${l.addr.toString(16)}</span> <span style="color:${Editor.getColor(l.type)}">${l.text}</span></div>`
            ).join('');
            this.msg("Ensamblado Correctamente", false);
        } catch(e) { this.msg(e.message, true); }
    },
    
    step: function() { cpu.step(); this.ui(); },
    run: function() {
        document.getElementById('btn-run').style.display='none';
        document.getElementById('btn-pause').style.display='inline-flex';
        this.timer = setInterval(()=>this.step(), 400);
    },
    pause: function() {
        clearInterval(this.timer);
        document.getElementById('btn-run').style.display='inline-flex';
        document.getElementById('btn-pause').style.display='none';
    },
    reset: function() { this.pause(); cpu.reset(); diag.reset(); this.ui(); },
    
    manualWriteReg: function() {
        const id = document.getElementById('manual-reg-id').value.replace('x','');
        const val = parseInt(document.getElementById('manual-reg-val').value);
        if(!isNaN(val)) { cpu.regs[id]=val; this.ui(); }
    },
    manualWriteMem: function() {
        const a = parseInt(document.getElementById('manual-mem-addr').value);
        const v = parseInt(document.getElementById('manual-mem-val').value);
        if(!isNaN(v)) { cpu.w32(a,v); this.ui(); }
    },
    
    ui: function() {
        document.getElementById('cycle-count').innerText = "Ciclos: " + cpu.cycles;
        document.getElementById('pc-display').innerText = "PC: 0x" + cpu.pc.toString(16);
        
        ['IF','ID','EX','MEM','WB'].forEach(s => {
            const i = cpu.pipe[s].instr;
            const el = document.getElementById('view-'+s.toLowerCase());
            const lbl = el.querySelector('.lbl');
            const val = el.querySelector('.val');
            
            if(i) {
                const c = Editor.getColor(i.op);
                el.style.borderColor = c; 
                lbl.style.color = c;
                val.innerText = i.op.toUpperCase();
                val.style.color = 'white';
                if(s==='EX') diag.update(i);
            } else {
                el.style.borderColor = '#444'; 
                lbl.style.color = '#777';
                val.innerText = '-';
                val.style.color = '#555';
            }
        });

        const tr = document.getElementById('registers-table'); tr.innerHTML='';
        for(let i=0;i<32;i++) if(cpu.regs[i]!==0||i<8) tr.innerHTML+=`<tr><td>x${i}</td><td>${cpu.regs[i]}</td></tr>`;
        
        const tm = document.getElementById('memory-table'); tm.innerHTML='';
        for(let i=0;i<48;i+=4) {
            let v = cpu.r32(i);
            if(v!==0) tm.innerHTML+=`<tr><td>0x${i.toString(16)}</td><td>${v}</td></tr>`;
        }
    },
    msg: function(m, e) { 
        const el=document.getElementById('status-msg'); 
        el.innerText=m; 
        el.style.color=e?'#ff6b6b':'#4ec9b0'; 
    }
};

window.onload = ()=>app.init();