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
let variants = [
 ("swarm", "the power of the swarm", "in your hands."),
 ("intelligence", "all your devices.", "one intelligence.")
]
var exports = ["neural-avatar-3000.png"]
for (name, first, second) in variants {
 for factor in [1,2] {
  let file="neural-banner-\(name)-\(1500*factor)x\(500*factor).png"
  save(1500*factor,500*factor,root+"/brand/"+file) {
   NSGraphicsContext.current!.cgContext.scaleBy(x:CGFloat(factor),y:CGFloat(factor))
   NSColor.black.setFill();NSRect(x:0,y:0,width:1500,height:500).fill()
   let points:[NSPoint]=(0..<52).map {i in NSPoint(x:CGFloat(55+(i*137)%550),y:CGFloat(35+(i*83)%430))}
   for i in points.indices {
    for j in points.indices where j>i && hypot(points[j].x-points[i].x,points[j].y-points[i].y)<110 {
     let line=NSBezierPath();line.move(to:points[i]);line.line(to:points[j]);line.lineWidth=0.8
     NSColor(white:1,alpha:0.18).setStroke();line.stroke()
    }
    NSColor(white:1,alpha:i%6==0 ? 0.8:0.35).setFill()
    let r:CGFloat=i%6==0 ? 2.8:1.6
    NSBezierPath(ovalIn:NSRect(x:points[i].x-r,y:points[i].y-r,width:r*2,height:r*2)).fill()
   }
   let attrs:[NSAttributedString.Key:Any] = [.font:NSFont(name:"HelveticaNeue",size:54)!, .foregroundColor:NSColor.white,.kern:-0.7]
   (first as NSString).draw(at:NSPoint(x:675,y:175),withAttributes:attrs)
   (second as NSString).draw(at:NSPoint(x:675,y:244),withAttributes:attrs)
  }
  exports.append(file)
 }
}
for file in exports {
 let target=desktop+"/"+file
 if FileManager.default.fileExists(atPath:target) {try! FileManager.default.removeItem(atPath:target)}
 try! FileManager.default.copyItem(atPath:root+"/brand/"+file,toPath:target)
}
