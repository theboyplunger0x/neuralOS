import AppKit
let root = CommandLine.arguments[1]
let desktop = NSHomeDirectory() + "/Desktop"
func save(_ width: Int, _ height: Int, _ path: String, draw: () -> Void) {
 let image = NSImage(size:NSSize(width:width,height:height))
 image.lockFocusFlipped(true); draw(); image.unlockFocus()
 let bitmap = NSBitmapImageRep(data:image.tiffRepresentation!)!
 try! bitmap.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:path))
}
func n(_ origin: NSPoint, _ scale: CGFloat) {
 NSGraphicsContext.saveGraphicsState()
 NSGraphicsContext.current!.cgContext.translateBy(x:origin.x,y:origin.y)
 NSGraphicsContext.current!.cgContext.scaleBy(x:scale,y:scale)
 let p = NSBezierPath()
 p.move(to:NSPoint(x:13,y:34)); p.line(to:NSPoint(x:13,y:15)); p.line(to:NSPoint(x:19,y:15)); p.line(to:NSPoint(x:19,y:18))
 p.curve(to:NSPoint(x:27,y:14),controlPoint1:NSPoint(x:21,y:15),controlPoint2:NSPoint(x:24,y:14))
 p.curve(to:NSPoint(x:36,y:25),controlPoint1:NSPoint(x:33,y:14),controlPoint2:NSPoint(x:36,y:18))
 p.line(to:NSPoint(x:36,y:34));p.line(to:NSPoint(x:30,y:34));p.line(to:NSPoint(x:30,y:25))
 p.curve(to:NSPoint(x:25,y:20),controlPoint1:NSPoint(x:30,y:21),controlPoint2:NSPoint(x:28,y:20))
 p.curve(to:NSPoint(x:19,y:26),controlPoint1:NSPoint(x:21,y:20),controlPoint2:NSPoint(x:19,y:23))
 p.line(to:NSPoint(x:19,y:34));p.close();NSColor.white.setFill();p.fill()
 NSGraphicsContext.restoreGraphicsState()
}
save(3000,3000,root+"/brand/neural-avatar-3000.png") {
 NSColor.black.setFill(); NSRect(x:0,y:0,width:3000,height:3000).fill()
 n(NSPoint(x:30,y:60),61.25)
}
save(1024,1024,root+"/desktop/icon.png") {
 NSColor(calibratedWhite:0.063,alpha:1).setFill();NSBezierPath(roundedRect:NSRect(x:0,y:0,width:1024,height:1024),xRadius:220,yRadius:220).fill()
 n(NSPoint(x:0,y:0),1024/48)
}
save(1500,500,root+"/brand/neural-banner-1500x500.png") {
 NSColor.black.setFill();NSRect(x:0,y:0,width:1500,height:500).fill()
 let font=NSFont(name:"HelveticaNeue-Medium",size:94)!
 ("neural" as NSString).draw(at:NSPoint(x:930,y:164),withAttributes:[.font:font,.foregroundColor:NSColor.white,.kern:-4])
 ("the power of the swarm in your hands." as NSString).draw(at:NSPoint(x:935,y:286),withAttributes:[.font:NSFont(name:"HelveticaNeue",size:19)!, .foregroundColor:NSColor(white:1,alpha:0.66)])
}
save(3000,1000,root+"/brand/neural-banner-3000x1000.png") {
 NSGraphicsContext.current!.cgContext.scaleBy(x:2,y:2)
 NSColor.black.setFill();NSRect(x:0,y:0,width:1500,height:500).fill()
 let font=NSFont(name:"HelveticaNeue-Medium",size:94)!
 ("neural" as NSString).draw(at:NSPoint(x:930,y:164),withAttributes:[.font:font,.foregroundColor:NSColor.white,.kern:-4])
 ("the power of the swarm in your hands." as NSString).draw(at:NSPoint(x:935,y:286),withAttributes:[.font:NSFont(name:"HelveticaNeue",size:19)!, .foregroundColor:NSColor(white:1,alpha:0.66)])
}
for file in ["neural-avatar-3000.png","neural-banner-1500x500.png","neural-banner-3000x1000.png"] {
 let target=desktop+"/"+file
 if FileManager.default.fileExists(atPath:target) {try! FileManager.default.removeItem(atPath:target)}
 try! FileManager.default.copyItem(atPath:root+"/brand/"+file,toPath:target)
}
